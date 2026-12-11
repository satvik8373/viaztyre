import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const targetSchema = z.object({
  staff_id: z.string(),
  territory_id: z.string().optional().nullable(),
  period_type: z.enum(['weekly', 'monthly']),
  period_start: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  period_end: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  target_order_value: z.number().min(0),
  target_order_qty: z.number().int().min(0),
  target_visits: z.number().int().min(0),
  target_new_dealers: z.number().int().min(0).default(0),
});

export function createTargetsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      let targets = store.data.sales_targets.slice();
      if (staffId) targets = targets.filter((t) => t.staff_id === staffId);

      const enriched = targets.map((tgt) => {
        const u = store.data.users.find((x) => x.id === tgt.staff_id);
        const ter = tgt.territory_id ? store.data.territories.find((x) => x.id === tgt.territory_id) : null;
        const orders = store.data.sales_orders.filter(
          (o) =>
            o.staff_id === tgt.staff_id &&
            o.status === 'approved' &&
            o.order_date >= tgt.period_start &&
            o.order_date <= tgt.period_end,
        );
        const actual_order_value = orders.reduce((s, o) => s + Number(o.grand_total || 0), 0);
        const visits = store.data.dealer_visits.filter(
          (v) =>
            v.staff_id === tgt.staff_id &&
            (v.status === 'submitted' || v.status === 'approved') &&
            v.check_in_at.slice(0, 10) >= tgt.period_start &&
            v.check_in_at.slice(0, 10) <= tgt.period_end,
        );
        const productive_visits = visits.filter((v) =>
          ['productive', 'order_taken', 'collection_done'].includes(v.outcome || ''),
        ).length;
        const targetVal = Number(tgt.target_order_value || 0);
        const achievement_pct = targetVal > 0 ? Number(((actual_order_value / targetVal) * 100).toFixed(1)) : null;

        return {
          ...tgt,
          staff_name: u?.full_name ?? '',
          employee_code: u?.employee_code ?? '',
          territory_name: ter?.name ?? null,
          actual_order_value,
          actual_order_count: orders.length,
          actual_visits: visits.length,
          productive_visits,
          achievement_pct,
        };
      });

      res.json({ data: enriched });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const body = targetSchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      const created = {
        id,
        ...body,
        territory_id: body.territory_id ?? null,
        created_by: req.user!.id,
        created_at: now,
        updated_at: now,
      };
      store.data.sales_targets.push(created);
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'TARGET_ASSIGNED',
        entityType: 'sales_targets',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
