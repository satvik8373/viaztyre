import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const visitCheckInSchema = z.object({
  dealer_id: z.string(),
  tour_plan_item_id: z.string().optional().nullable(),
  is_planned: z.boolean().default(true),
  unplanned_reason: z.string().optional().nullable(),
  purpose: z.string().min(2),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  accuracy_m: z.number().optional().nullable(),
});

const visitSubmitSchema = z.object({
  outcome: z.enum(['productive', 'order_taken', 'collection_done', 'follow_up_needed', 'no_order', 'shop_closed']),
  notes: z.string().optional().nullable(),
  attachment_url: z.string().optional().nullable(),
  next_followup_at: z.string().optional().nullable(),
});

export function createVisitsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const dealerId = (req.query.dealerId as string) || '';
      const status = (req.query.status as string) || '';

      let sql = `
        SELECT v.*, d.business_name AS dealer_name, d.city AS dealer_city, u.full_name AS staff_name
        FROM dealer_visits v
        JOIN dealers d ON v.dealer_id = d.id
        JOIN users u ON v.staff_id = u.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND v.staff_id = ?`;
        params.push(staffId);
      }
      if (dealerId) {
        sql += ` AND v.dealer_id = ?`;
        params.push(dealerId);
      }
      if (status) {
        sql += ` AND v.status = ?`;
        params.push(status);
      }
      sql += ` ORDER BY v.check_in_at DESC LIMIT 200`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/check-in', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = visitCheckInSchema.parse(req.body);
      if (!body.is_planned && !body.unplanned_reason) {
        throw new ApiError(400, 'UNPLANNED_REASON_REQUIRED', 'Unplanned visits require a reason');
      }

      const activeVisit = db
        .prepare(`SELECT id FROM dealer_visits WHERE staff_id = ? AND status = 'in_progress'`)
        .get(req.user!.id);
      if (activeVisit) {
        throw new ApiError(409, 'ACTIVE_VISIT_EXISTS', 'Please submit or check out of your current dealer visit first');
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO dealer_visits (id, staff_id, dealer_id, tour_plan_item_id, is_planned, unplanned_reason, check_in_at, check_in_lat, check_in_lng, check_in_accuracy_m, purpose, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'in_progress', ?, ?)`,
      ).run(
        id,
        req.user!.id,
        body.dealer_id,
        body.tour_plan_item_id ?? null,
        body.is_planned ? 1 : 0,
        body.unplanned_reason ?? null,
        now,
        body.latitude ?? null,
        body.longitude ?? null,
        body.accuracy_m ?? null,
        body.purpose,
        now,
        now,
      );

      res.status(201).json({ data: db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/check-out', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const visit = db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) as { staff_id: string } | undefined;
      if (!visit) throw new ApiError(404, 'NOT_FOUND', 'Visit not found');
      if (req.user!.role === 'staff' && visit.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot modify another staff visit');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE dealer_visits SET check_out_at = ?, updated_at = ? WHERE id = ?`).run(now, now, id);
      res.json({ data: db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/submit', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const visit = db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) as
        | { staff_id: string; dealer_id: string; status: string; tour_plan_item_id: string | null }
        | undefined;
      if (!visit) throw new ApiError(404, 'NOT_FOUND', 'Visit not found');
      if (req.user!.role === 'staff' && visit.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot submit another staff visit');
      }
      if (visit.status !== 'in_progress') {
        throw new ApiError(409, 'VISIT_IMMUTABLE', 'Submitted visit is immutable; use manager review workflow for corrections');
      }

      const body = visitSubmitSchema.parse(req.body);
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE dealer_visits SET
          outcome = ?, notes = ?, attachment_url = ?, next_followup_at = ?,
          check_out_at = COALESCE(check_out_at, ?),
          status = 'submitted', submitted_at = ?, updated_at = ?
         WHERE id = ?`,
      ).run(body.outcome, body.notes ?? null, body.attachment_url ?? null, body.next_followup_at ?? null, now, now, now, id);

      if (visit.tour_plan_item_id) {
        db.prepare(`UPDATE tour_plan_items SET status = 'visited', updated_at = ? WHERE id = ?`).run(now, visit.tour_plan_item_id);
      }

      if (body.next_followup_at) {
        db.prepare(
          `INSERT INTO followups (id, dealer_id, staff_id, visit_id, subject, notes, due_at, status, created_by, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
        ).run(
          uuidv4(),
          visit.dealer_id,
          visit.staff_id,
          id,
          `Follow-up from visit (${body.outcome})`,
          body.notes ?? null,
          body.next_followup_at,
          req.user!.id,
          now,
          now,
        );
      }

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'VISIT_SUBMITTED',
        entityType: 'dealer_visits',
        entityId: id,
        newValues: { outcome: body.outcome },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/review', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { status, reason } = z
        .object({ status: z.enum(['approved', 'rejected', 'corrected']), reason: z.string().min(2) })
        .parse(req.body);
      const now = new Date().toISOString();

      db.prepare(
        `UPDATE dealer_visits SET status = ?, reviewed_by = ?, reviewed_at = ?, review_reason = ?, updated_at = ? WHERE id = ?`,
      ).run(status, req.user!.id, now, reason, now, id);

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: `VISIT_${status.toUpperCase()}`,
        entityType: 'dealer_visits',
        entityId: id,
        newValues: { status, reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM dealer_visits WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
