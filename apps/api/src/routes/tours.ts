import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { createNotification, writeAuditLog } from '../utils/audit.js';

const tourPlanSchema = z.object({
  plan_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  staff_id: z.string(),
  notes: z.string().optional().nullable(),
  items: z
    .array(
      z.object({
        dealer_id: z.string(),
        sequence_no: z.number().int().min(1),
        purpose: z.string().min(2),
      }),
    )
    .min(1),
});

export function createToursRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      let sql = `
        SELECT tp.*, u.full_name AS staff_name, u.employee_code, t.name AS territory_name
        FROM tour_plans tp
        JOIN users u ON tp.staff_id = u.id
        LEFT JOIN territories t ON u.territory_id = t.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (date) {
        sql += ` AND tp.plan_date = ?`;
        params.push(date);
      }
      if (staffId) {
        sql += ` AND tp.staff_id = ?`;
        params.push(staffId);
      }
      sql += ` ORDER BY tp.plan_date DESC`;

      const plans = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
      const itemStmt = db.prepare(
        `SELECT tpi.*, d.business_name AS dealer_name, d.city, d.phone, d.address_line, d.latitude, d.longitude
         FROM tour_plan_items tpi
         JOIN dealers d ON tpi.dealer_id = d.id
         WHERE tpi.tour_plan_id = ?
         ORDER BY tpi.sequence_no ASC`,
      );

      const enriched = plans.map((p) => ({
        ...p,
        items: itemStmt.all(p.id as string),
      }));

      res.json({ data: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = tourPlanSchema.parse(req.body);
      if (req.user!.role === 'staff' && body.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Staff can only propose tour plans for themselves');
      }

      const existing = db
        .prepare(`SELECT id FROM tour_plans WHERE staff_id = ? AND plan_date = ?`)
        .get(body.staff_id, body.plan_date);
      if (existing) {
        throw new ApiError(409, 'DUPLICATE_TOUR_PLAN', 'A tour plan already exists for this staff member on the selected date');
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      const status = req.user!.role === 'staff' ? 'submitted' : 'published';

      db.prepare(
        `INSERT INTO tour_plans (id, plan_date, staff_id, created_by, status, notes, approved_by, approved_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        body.plan_date,
        body.staff_id,
        req.user!.id,
        status,
        body.notes ?? null,
        status === 'published' ? req.user!.id : null,
        status === 'published' ? now : null,
        now,
        now,
      );

      const insertItem = db.prepare(
        `INSERT INTO tour_plan_items (id, tour_plan_id, dealer_id, sequence_no, purpose, status, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, 'planned', ?, ?)`,
      );
      for (const item of body.items) {
        insertItem.run(uuidv4(), id, item.dealer_id, item.sequence_no, item.purpose, now, now);
      }

      if (status === 'published' && body.staff_id !== req.user!.id) {
        createNotification(
          db,
          body.staff_id,
          'tour_assigned',
          `Tour Plan Assigned (${body.plan_date})`,
          `You have ${body.items.length} planned dealer visits for ${body.plan_date}.`,
          'tour_plans',
          id,
        );
      }

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'TOUR_PLAN_CREATED',
        entityType: 'tour_plans',
        entityId: id,
        newValues: { plan_date: body.plan_date, staff_id: body.staff_id, count: body.items.length, status },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const created = db.prepare(`SELECT * FROM tour_plans WHERE id = ?`).get(id);
      const items = db.prepare(`SELECT * FROM tour_plan_items WHERE tour_plan_id = ? ORDER BY sequence_no ASC`).all(id);
      res.status(201).json({ data: { ...(created as object), items } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/assign', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const now = new Date().toISOString();
      const plan = db.prepare(`SELECT * FROM tour_plans WHERE id = ?`).get(id) as { staff_id: string; plan_date: string } | undefined;
      if (!plan) throw new ApiError(404, 'NOT_FOUND', 'Tour plan not found');

      db.prepare(`UPDATE tour_plans SET status = 'published', approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        now,
        id,
      );

      createNotification(
        db,
        plan.staff_id,
        'tour_assigned',
        `Tour Plan Published (${plan.plan_date})`,
        `Your tour plan for ${plan.plan_date} has been approved and published.`,
        'tour_plans',
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'TOUR_PLAN_PUBLISHED',
        entityType: 'tour_plans',
        entityId: id,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM tour_plans WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/items/:itemId/skip', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const itemId = String(req.params.itemId);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const plan = db.prepare(`SELECT staff_id FROM tour_plans WHERE id = ?`).get(id) as { staff_id: string } | undefined;
      if (!plan) throw new ApiError(404, 'NOT_FOUND', 'Tour plan not found');
      if (req.user!.role === 'staff' && plan.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot modify another staff member tour');
      }

      db.prepare(`UPDATE tour_plan_items SET status = 'skipped', skip_reason = ?, updated_at = ? WHERE id = ? AND tour_plan_id = ?`).run(
        reason,
        new Date().toISOString(),
        itemId,
        id,
      );
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
