import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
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

export function createFollowupsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';

      let rows = store.data.followups.slice();
      if (staffId) rows = rows.filter((f) => f.staff_id === staffId);
      if (status) rows = rows.filter((f) => f.status === status);
      rows.sort((a, b) => a.due_at.localeCompare(b.due_at));

      res.json({
        data: rows.slice(0, 200).map((f) => {
          const d = store.data.dealers.find((x) => x.id === f.dealer_id);
          const u = store.data.users.find((x) => x.id === f.staff_id);
          return { ...f, dealer_name: d?.business_name ?? '', dealer_city: d?.city ?? '', staff_name: u?.full_name ?? '' };
        }),
      });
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

      const created = {
        id,
        dealer_id: body.dealer_id,
        staff_id: targetStaffId,
        visit_id: body.visit_id ?? null,
        subject: body.subject,
        notes: body.notes ?? null,
        due_at: body.due_at,
        status: 'open',
        created_by: req.user!.id,
        created_at: now,
        updated_at: now,
      };
      store.data.followups.push(created);
      store.data.followup_history.push({
        id: uuidv4(),
        followup_id: id,
        action: 'CREATED',
        new_staff_id: targetStaffId,
        new_due_at: body.due_at,
        actor_id: req.user!.id,
        created_at: now,
      });
      store.save();

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/complete', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = store.data.followups.find((f) => f.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Follow-up not found');
      if (req.user!.role === 'staff' && existing.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot complete another staff member follow-up');
      }

      const { outcome_notes } = z.object({ outcome_notes: z.string().optional() }).parse(req.body ?? {});
      const now = new Date().toISOString();
      existing.status = 'completed';
      existing.completed_at = now;
      existing.outcome_notes = outcome_notes ?? null;
      existing.updated_at = now;
      store.data.followup_history.push({
        id: uuidv4(),
        followup_id: id,
        action: 'COMPLETED',
        reason: outcome_notes ?? null,
        actor_id: req.user!.id,
        created_at: now,
      });
      store.save();

      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reassign', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = store.data.followups.find((f) => f.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Follow-up not found');

      const body = z
        .object({ staff_id: z.string().optional(), due_at: z.string().optional(), reason: z.string().min(2) })
        .parse(req.body);

      const now = new Date().toISOString();
      const oldStaff = existing.staff_id;
      const oldDue = existing.due_at;
      const newStaff = body.staff_id ?? oldStaff;
      const newDue = body.due_at ?? oldDue;

      existing.staff_id = newStaff;
      existing.due_at = newDue;
      existing.updated_at = now;
      store.data.followup_history.push({
        id: uuidv4(),
        followup_id: id,
        action: 'REASSIGNED',
        old_staff_id: oldStaff,
        new_staff_id: newStaff,
        old_due_at: oldDue,
        new_due_at: newDue,
        reason: body.reason,
        actor_id: req.user!.id,
        created_at: now,
      });
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'FOLLOWUP_REASSIGNED',
        entityType: 'followups',
        entityId: id,
        oldValues: { staff_id: oldStaff, due_at: oldDue },
        newValues: { staff_id: newStaff, due_at: newDue, reason: body.reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
