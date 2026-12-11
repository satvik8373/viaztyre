import { Router } from 'express';
import type { DatabaseSync } from '../db/connection.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { getIstDateString } from '../utils/time.js';

export function createReportsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/dashboard', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || getIstDateString();
      const territoryId = (req.query.territoryId as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      // Staff pool
      let staffSql = `SELECT id, full_name, territory_id FROM users WHERE role = 'staff' AND is_active = 1`;
      const staffParams: string[] = [];
      if (territoryId) {
        staffSql += ` AND territory_id = ?`;
        staffParams.push(territoryId);
      }
      if (staffId) {
        staffSql += ` AND id = ?`;
        staffParams.push(staffId);
      }
      const staffList = db.prepare(staffSql).all(...staffParams) as Array<{ id: string; full_name: string }>;
      const staffIds = staffList.map((s) => s.id);
      const placeholders = staffIds.length ? staffIds.map(() => '?').join(',') : `'__none__'`;

      const checkedIn = db
        .prepare(`SELECT COUNT(DISTINCT user_id) AS cnt FROM attendance WHERE attendance_date = ? AND status = 'checked_in' AND user_id IN (${placeholders})`)
        .get(date, ...staffIds) as { cnt: number };

      const totalAttendance = db
        .prepare(`SELECT COUNT(DISTINCT user_id) AS cnt FROM attendance WHERE attendance_date = ? AND user_id IN (${placeholders})`)
        .get(date, ...staffIds) as { cnt: number };

      const plannedVisits = db
        .prepare(
          `SELECT COUNT(*) AS total, SUM(CASE WHEN tpi.status = 'visited' THEN 1 ELSE 0 END) AS completed
           FROM tour_plan_items tpi
           JOIN tour_plans tp ON tpi.tour_plan_id = tp.id
           WHERE tp.plan_date = ? AND tp.staff_id IN (${placeholders})`,
        )
        .get(date, ...staffIds) as { total: number; completed: number | null };

      const visitStats = db
        .prepare(
          `SELECT COUNT(*) AS total_visits,
                  SUM(CASE WHEN outcome IN ('productive', 'order_taken', 'collection_done') THEN 1 ELSE 0 END) AS productive_visits
           FROM dealer_visits
           WHERE substr(check_in_at, 1, 10) = ? AND staff_id IN (${placeholders})`,
        )
        .get(date, ...staffIds) as { total_visits: number; productive_visits: number | null };

      const orderStats = db
        .prepare(
          `SELECT COUNT(*) AS total_orders,
                  COALESCE(SUM(grand_total), 0) AS total_value,
                  SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) AS approved_orders,
                  COALESCE(SUM(CASE WHEN status = 'approved' THEN grand_total ELSE 0 END), 0) AS approved_value,
                  SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS pending_orders
           FROM sales_orders
           WHERE order_date = ? AND staff_id IN (${placeholders})`,
        )
        .get(date, ...staffIds) as {
        total_orders: number;
        total_value: number;
        approved_orders: number | null;
        approved_value: number;
        pending_orders: number | null;
      };

      const collectionStats = db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN status = 'verified' THEN amount ELSE 0 END), 0) AS verified_amount,
                  COALESCE(SUM(CASE WHEN status = 'pending_verification' THEN amount ELSE 0 END), 0) AS pending_amount,
                  COUNT(CASE WHEN status = 'pending_verification' THEN 1 END) AS pending_count
           FROM collections
           WHERE collection_date = ? AND staff_id IN (${placeholders})`,
        )
        .get(date, ...staffIds) as { verified_amount: number; pending_amount: number; pending_count: number };

      const nowIso = new Date().toISOString();
      const followupStats = db
        .prepare(
          `SELECT COUNT(CASE WHEN status = 'open' AND substr(due_at, 1, 10) = ? THEN 1 END) AS due_today,
                  COUNT(CASE WHEN status = 'open' AND due_at < ? THEN 1 END) AS overdue
           FROM followups
           WHERE staff_id IN (${placeholders})`,
        )
        .get(date, nowIso, ...staffIds) as { due_today: number; overdue: number };

      const monthPrefix = date.slice(0, 7);
      const targetAgg = db
        .prepare(
          `SELECT COALESCE(SUM(target_order_value), 0) AS target_value
           FROM sales_targets
           WHERE period_start LIKE ? AND staff_id IN (${placeholders})`,
        )
        .get(`${monthPrefix}%`, ...staffIds) as { target_value: number };

      const monthApproved = db
        .prepare(
          `SELECT COALESCE(SUM(grand_total), 0) AS actual_value
           FROM sales_orders
           WHERE order_date LIKE ? AND status = 'approved' AND staff_id IN (${placeholders})`,
        )
        .get(`${monthPrefix}%`, ...staffIds) as { actual_value: number };

      const recentActivities = db
        .prepare(
          `SELECT al.id, al.action, al.entity_type, al.entity_id, al.created_at, u.full_name AS actor_name
           FROM audit_logs al
           LEFT JOIN users u ON al.actor_id = u.id
           ORDER BY al.created_at DESC LIMIT 12`,
        )
        .all();

      const territoryBreakdown = db
        .prepare(
          `SELECT t.name AS territory,
                  COALESCE(SUM(CASE WHEN o.status = 'approved' THEN o.grand_total ELSE 0 END), 0) AS approved_sales,
                  COUNT(DISTINCT v.id) AS visits
           FROM territories t
           LEFT JOIN dealers d ON d.territory_id = t.id
           LEFT JOIN sales_orders o ON o.dealer_id = d.id
           LEFT JOIN dealer_visits v ON v.dealer_id = d.id
           GROUP BY t.id, t.name
           ORDER BY approved_sales DESC`,
        )
        .all();

      res.json({
        data: {
          date,
          staff_total: staffList.length,
          staff_checked_in: checkedIn.cnt,
          staff_checked_in_today: totalAttendance.cnt,
          planned_visits_total: plannedVisits.total,
          planned_visits_completed: plannedVisits.completed ?? 0,
          total_visits: visitStats.total_visits,
          productive_visits: visitStats.productive_visits ?? 0,
          orders_count: orderStats.total_orders,
          orders_value: orderStats.total_value,
          approved_orders_count: orderStats.approved_orders ?? 0,
          approved_orders_value: orderStats.approved_value,
          pending_orders_count: orderStats.pending_orders ?? 0,
          verified_collections: collectionStats.verified_amount,
          pending_collections: collectionStats.pending_amount,
          pending_collections_count: collectionStats.pending_count,
          followups_due_today: followupStats.due_today,
          followups_overdue: followupStats.overdue,
          monthly_target_value: targetAgg.target_value,
          monthly_actual_value: monthApproved.actual_value,
          target_achievement_pct:
            targetAgg.target_value > 0 ? Number(((monthApproved.actual_value / targetAgg.target_value) * 100).toFixed(1)) : null,
          recent_activities: recentActivities,
          territory_breakdown: territoryBreakdown,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/daily', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || getIstDateString();
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      let sql = `SELECT u.id AS staff_id, u.employee_code, u.full_name, t.name AS territory_name FROM users u LEFT JOIN territories t ON u.territory_id = t.id WHERE u.role = 'staff' AND u.is_active = 1`;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND u.id = ?`;
        params.push(staffId);
      }
      const staff = db.prepare(sql).all(...params) as Array<{ staff_id: string; employee_code: string; full_name: string; territory_name: string }>;

      const rows = staff.map((s) => {
        const att = db
          .prepare(`SELECT status, working_minutes, exception_status FROM attendance WHERE user_id = ? AND attendance_date = ? LIMIT 1`)
          .get(s.staff_id, date) as { status: string; working_minutes: number; exception_status: string } | undefined;
        const vis = db
          .prepare(
            `SELECT COUNT(*) AS total, SUM(CASE WHEN outcome IN ('productive', 'order_taken', 'collection_done') THEN 1 ELSE 0 END) AS productive
             FROM dealer_visits WHERE staff_id = ? AND substr(check_in_at, 1, 10) = ?`,
          )
          .get(s.staff_id, date) as { total: number; productive: number | null };
        const ord = db
          .prepare(
            `SELECT COUNT(*) AS cnt, COALESCE(SUM(grand_total), 0) AS val, COALESCE(SUM(CASE WHEN status = 'approved' THEN grand_total ELSE 0 END), 0) AS approved_val
             FROM sales_orders WHERE staff_id = ? AND order_date = ?`,
          )
          .get(s.staff_id, date) as { cnt: number; val: number; approved_val: number };
        const col = db
          .prepare(
            `SELECT COALESCE(SUM(CASE WHEN status = 'verified' THEN amount ELSE 0 END), 0) AS verified,
                    COALESCE(SUM(CASE WHEN status = 'pending_verification' THEN amount ELSE 0 END), 0) AS pending
             FROM collections WHERE staff_id = ? AND collection_date = ?`,
          )
          .get(s.staff_id, date) as { verified: number; pending: number };

        return {
          ...s,
          date,
          attendance_status: att?.status ?? 'absent',
          working_minutes: att?.working_minutes ?? 0,
          gps_exception: att?.exception_status ?? 'none',
          visits_total: vis.total,
          visits_productive: vis.productive ?? 0,
          orders_count: ord.cnt,
          orders_submitted_value: ord.val,
          orders_approved_value: ord.approved_val,
          collections_verified: col.verified,
          collections_pending: col.pending,
        };
      });

      res.json({ data: rows });
    } catch (err) {
      next(err);
    }
  });

  router.get('/sales', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const from = (req.query.from as string) || '2026-01-01';
      const to = (req.query.to as string) || '2099-12-31';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      let sql = `
        SELECT o.order_date, o.order_number, o.status, o.subtotal, o.discount_total, o.tax_total, o.grand_total,
               d.business_name AS dealer_name, t.name AS territory_name, u.full_name AS staff_name
        FROM sales_orders o
        JOIN dealers d ON o.dealer_id = d.id
        JOIN users u ON o.staff_id = u.id
        LEFT JOIN territories t ON d.territory_id = t.id
        WHERE o.order_date BETWEEN ? AND ?
      `;
      const params: string[] = [from, to];
      if (staffId) {
        sql += ` AND o.staff_id = ?`;
        params.push(staffId);
      }
      sql += ` ORDER BY o.order_date DESC`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireAuth, requireRole('owner', 'admin', 'manager', 'accounts'), (req: AuthedRequest, res) => {
    const type = (req.query.type as string) || 'sales';
    let rows: Array<Record<string, unknown>> = [];
    if (type === 'collections') {
      rows = db
        .prepare(
          `SELECT c.collection_number, c.collection_date, d.business_name AS dealer, u.full_name AS staff, c.payment_mode, c.reference_no, c.amount, c.status
           FROM collections c JOIN dealers d ON c.dealer_id = d.id JOIN users u ON c.staff_id = u.id ORDER BY c.collection_date DESC`,
        )
        .all() as Array<Record<string, unknown>>;
    } else {
      rows = db
        .prepare(
          `SELECT o.order_number, o.order_date, d.business_name AS dealer, u.full_name AS staff, o.subtotal, o.tax_total, o.grand_total, o.status
           FROM sales_orders o JOIN dealers d ON o.dealer_id = d.id JOIN users u ON o.staff_id = u.id ORDER BY o.order_date DESC`,
        )
        .all() as Array<Record<string, unknown>>;
    }

    const headers = rows.length ? Object.keys(rows[0]) : ['no_data'];
    const csv = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="viaz-${type}-report.csv"`);
    res.send(csv);
  });

  return router;
}
