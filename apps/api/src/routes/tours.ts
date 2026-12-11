import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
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

export function createToursRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      let plans = store.data.tour_plans.slice();
      if (date) plans = plans.filter((p) => p.plan_date === date);
      if (staffId) plans = plans.filter((p) => p.staff_id === staffId);
      plans.sort((a, b) => b.plan_date.localeCompare(a.plan_date));

      const enriched = plans.map((p) => {
        const u = store.data.users.find((x) => x.id === p.staff_id);
        const t = u?.territory_id ? store.data.territories.find((x) => x.id === u.territory_id) : null;
        const items = store.data.tour_plan_items
          .filter((it) => it.tour_plan_id === p.id)
          .sort((a, b) => a.sequence_no - b.sequence_no)
          .map((it) => {
            const d = store.data.dealers.find((x) => x.id === it.dealer_id);
            return {
              ...it,
              dealer_name: d?.business_name ?? '',
              city: d?.city ?? '',
              phone: d?.phone ?? '',
              address_line: d?.address_line ?? '',
              latitude: d?.latitude ?? null,
              longitude: d?.longitude ?? null,
            };
          });
        return {
          ...p,
          staff_name: u?.full_name ?? '',
          employee_code: u?.employee_code ?? '',
          territory_name: t?.name ?? null,
          items,
        };
      });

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
      const existing = store.data.tour_plans.find(
        (p) => p.staff_id === body.staff_id && p.plan_date === body.plan_date,
      );
      if (existing) {
        throw new ApiError(409, 'DUPLICATE_TOUR_PLAN', 'A tour plan already exists for this staff member on the selected date');
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      const status = req.user!.role === 'staff' ? 'submitted' : 'published';

      const created = {
        id,
        plan_date: body.plan_date,
        staff_id: body.staff_id,
        created_by: req.user!.id,
        status,
        notes: body.notes ?? null,
        approved_by: status === 'published' ? req.user!.id : null,
        approved_at: status === 'published' ? now : null,
        created_at: now,
        updated_at: now,
      };
      store.data.tour_plans.push(created);

      const items = body.items.map((item) => ({
        id: uuidv4(),
        tour_plan_id: id,
        dealer_id: item.dealer_id,
        sequence_no: item.sequence_no,
        purpose: item.purpose,
        status: 'planned',
        skip_reason: null,
        created_at: now,
        updated_at: now,
      }));
      store.data.tour_plan_items.push(...items);
      store.save();

      if (status === 'published' && body.staff_id !== req.user!.id) {
        createNotification(
          store,
          body.staff_id,
          'tour_assigned',
          `Tour Plan Assigned (${body.plan_date})`,
          `You have ${body.items.length} planned dealer visits for ${body.plan_date}.`,
          'tour_plans',
          id,
        );
      }

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'TOUR_PLAN_CREATED',
        entityType: 'tour_plans',
        entityId: id,
        newValues: { plan_date: body.plan_date, staff_id: body.staff_id, count: body.items.length, status },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: { ...created, items } });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/assign', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const plan = store.data.tour_plans.find((p) => p.id === id);
      if (!plan) throw new ApiError(404, 'NOT_FOUND', 'Tour plan not found');

      const now = new Date().toISOString();
      plan.status = 'published';
      plan.approved_by = req.user!.id;
      plan.approved_at = now;
      plan.updated_at = now;
      store.save();

      createNotification(
        store,
        plan.staff_id,
        'tour_assigned',
        `Tour Plan Published (${plan.plan_date})`,
        `Your tour plan for ${plan.plan_date} has been approved and published.`,
        'tour_plans',
        id,
      );

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'TOUR_PLAN_PUBLISHED',
        entityType: 'tour_plans',
        entityId: id,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: plan });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/items/:itemId/skip', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const itemId = String(req.params.itemId);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const plan = store.data.tour_plans.find((p) => p.id === id);
      if (!plan) throw new ApiError(404, 'NOT_FOUND', 'Tour plan not found');
      if (req.user!.role === 'staff' && plan.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot modify another staff member tour');
      }
      const item = store.data.tour_plan_items.find((it) => it.id === itemId && it.tour_plan_id === id);
      if (item) {
        item.status = 'skipped';
        item.skip_reason = reason;
        item.updated_at = new Date().toISOString();
        store.save();
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
