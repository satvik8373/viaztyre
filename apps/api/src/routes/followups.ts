import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const followupSchema = z.object({
  dealer_id: z.string(),
  staff_id: z.string().optional(),
  visit_id: z.string().optional().nullable(),
  subject: z.string().min(2),
  notes: z.string().optional().nullable(),
  due_at: z.string(),
});

export function createFollowupsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';

      let sql = `
        SELECT f.*, d.business_name AS dealer_name, d.city AS dealer_city, u.full_name AS staff_name
        FROM followups f
        JOIN dealers d ON f.dealer_id = d.id
        JOIN users u ON f.staff_id = u.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND f.staff_id = ?`;
        params.push(staffId);
      }
      if (status) {
        sql += ` AND f.status = ?`;
        params.push(status);
      }
      sql += ` ORDER BY f.due_at ASC LIMIT 200`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = followupSchema.parse(req.body);
      const targetStaffId = req.user!.role === 'staff' ? req.user!.id : (body.staff_id ?? req.user!.id);
      const id = uuidv4();
      const now = new Date().toISOString();

      db.prepare(
        `INSERT INTO followups (id, dealer_id, staff_id, visit_id, subject, notes, due_at, status, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 'open', ?, ?, ?)`,
      ).run(id, body.dealer_id, targetStaffId, body.visit_id ?? null, body.subject, body.notes ?? null, body.due_at, req.user!.id, now, now);

      db.prepare(
        `INSERT INTO followup_history (id, followup_id, action, new_staff_id, new_due_at, actor_id, created_at)
         VALUES (?, ?, 'CREATED', ?, ?, ?, ?)`,
      ).run(uuidv4(), id, targetStaffId, body.due_at, req.user!.id, now);

      res.status(201).json({ data: db.prepare(`SELECT * FROM followups WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/complete', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM followups WHERE id = ?`).get(id) as { staff_id: string } | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Follow-up not found');
      if (req.user!.role === 'staff' && existing.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot complete another staff member follow-up');
      }

      const { outcome_notes } = z.object({ outcome_notes: z.string().optional() }).parse(req.body ?? {});
      const now = new Date().toISOString();
      db.prepare(`UPDATE followups SET status = 'completed', completed_at = ?, outcome_notes = ?, updated_at = ? WHERE id = ?`).run(
        now,
        outcome_notes ?? null,
        now,
        id,
      );
      db.prepare(`INSERT INTO followup_history (id, followup_id, action, reason, actor_id, created_at) VALUES (?, ?, 'COMPLETED', ?, ?, ?)`).run(
        uuidv4(),
        id,
        outcome_notes ?? null,
        req.user!.id,
        now,
      );

      res.json({ data: db.prepare(`SELECT * FROM followups WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reassign', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM followups WHERE id = ?`).get(id) as
        | { staff_id: string; due_at: string }
        | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Follow-up not found');

      const body = z
        .object({
          staff_id: z.string().optional(),
          due_at: z.string().optional(),
          reason: z.string().min(2),
        })
        .parse(req.body);

      const now = new Date().toISOString();
      const newStaff = body.staff_id ?? existing.staff_id;
      const newDue = body.due_at ?? existing.due_at;

      db.prepare(`UPDATE followups SET staff_id = ?, due_at = ?, updated_at = ? WHERE id = ?`).run(newStaff, newDue, now, id);
      db.prepare(
        `INSERT INTO followup_history (id, followup_id, action, old_staff_id, new_staff_id, old_due_at, new_due_at, reason, actor_id, created_at)
         VALUES (?, ?, 'REASSIGNED', ?, ?, ?, ?, ?, ?, ?)`,
      ).run(uuidv4(), id, existing.staff_id, newStaff, existing.due_at, newDue, body.reason, req.user!.id, now);

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'FOLLOWUP_REASSIGNED',
        entityType: 'followups',
        entityId: id,
        oldValues: { staff_id: existing.staff_id, due_at: existing.due_at },
        newValues: { staff_id: newStaff, due_at: newDue, reason: body.reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM followups WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
