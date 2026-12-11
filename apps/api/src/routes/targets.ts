import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createTargetsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      let sql = `
        SELECT st.*, u.full_name AS staff_name, u.employee_code, t.name AS territory_name
        FROM sales_targets st
        JOIN users u ON st.staff_id = u.id
        LEFT JOIN territories t ON st.territory_id = t.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND st.staff_id = ?`;
        params.push(staffId);
      }
      sql += ` ORDER BY st.period_start DESC, u.full_name ASC`;

      const targets = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
      const enriched = targets.map((tgt) => {
        const orderStats = db
          .prepare(
            `SELECT COUNT(*) AS order_count, COALESCE(SUM(grand_total), 0) AS actual_value
             FROM sales_orders
             WHERE staff_id = ? AND status = 'approved' AND order_date BETWEEN ? AND ?`,
          )
          .get(tgt.staff_id as string, tgt.period_start as string, tgt.period_end as string) as {
          order_count: number;
          actual_value: number;
        };

        const visitStats = db
          .prepare(
            `SELECT COUNT(*) AS actual_visits,
                    SUM(CASE WHEN outcome IN ('productive', 'order_taken', 'collection_done') THEN 1 ELSE 0 END) AS productive_visits
             FROM dealer_visits
             WHERE staff_id = ? AND status IN ('submitted', 'approved') AND substr(check_in_at, 1, 10) BETWEEN ? AND ?`,
          )
          .get(tgt.staff_id as string, tgt.period_start as string, tgt.period_end as string) as {
          actual_visits: number;
          productive_visits: number;
        };

        const targetVal = Number(tgt.target_order_value || 0);
        const achievementPct = targetVal > 0 ? Number(((orderStats.actual_value / targetVal) * 100).toFixed(1)) : null;

        return {
          ...tgt,
          actual_order_value: orderStats.actual_value,
          actual_order_count: orderStats.order_count,
          actual_visits: visitStats.actual_visits ?? 0,
          productive_visits: visitStats.productive_visits ?? 0,
          achievement_pct: achievementPct,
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
      db.prepare(
        `INSERT INTO sales_targets (id, staff_id, territory_id, period_type, period_start, period_end, target_order_value, target_order_qty, target_visits, target_new_dealers, created_by, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        body.staff_id,
        body.territory_id ?? null,
        body.period_type,
        body.period_start,
        body.period_end,
        body.target_order_value,
        body.target_order_qty,
        body.target_visits,
        body.target_new_dealers,
        req.user!.id,
        now,
        now,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'TARGET_ASSIGNED',
        entityType: 'sales_targets',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: db.prepare(`SELECT * FROM sales_targets WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
