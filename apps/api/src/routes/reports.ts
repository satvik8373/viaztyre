import { Router } from 'express';
import type { JsonStore } from '../db/store.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { getIstDateString } from '../utils/time.js';

export function createReportsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/dashboard', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const date = (req.query.date as string) || getIstDateString();
      const territoryId = (req.query.territoryId as string) || '';
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);

      let staffList = store.data.users.filter((u) => u.role === 'staff' && u.is_active === 1);
      if (territoryId) staffList = staffList.filter((s) => s.territory_id === territoryId);
      if (staffId) staffList = staffList.filter((s) => s.id === staffId);
      const staffIds = new Set(staffList.map((s) => s.id));

      const attToday = store.data.attendance.filter((a) => a.attendance_date === date && staffIds.has(a.user_id));
      const checkedIn = new Set(attToday.filter((a) => a.status === 'checked_in').map((a) => a.user_id)).size;
      const totalAttendance = new Set(attToday.map((a) => a.user_id)).size;

      const planIds = new Set(
        store.data.tour_plans.filter((tp) => tp.plan_date === date && staffIds.has(tp.staff_id)).map((tp) => tp.id),
      );
      const planItems = store.data.tour_plan_items.filter((tpi) => planIds.has(tpi.tour_plan_id));
      const plannedCompleted = planItems.filter((tpi) => tpi.status === 'visited').length;

      const visitsToday = store.data.dealer_visits.filter(
        (v) => v.check_in_at.slice(0, 10) === date && staffIds.has(v.staff_id),
      );
      const productiveVisits = visitsToday.filter((v) =>
        ['productive', 'order_taken', 'collection_done'].includes(v.outcome || ''),
      ).length;

      const ordersToday = store.data.sales_orders.filter((o) => o.order_date === date && staffIds.has(o.staff_id));
      const approvedOrdersToday = ordersToday.filter((o) => o.status === 'approved');
      const pendingOrdersToday = ordersToday.filter((o) => o.status === 'submitted');

      const colsToday = store.data.collections.filter((c) => c.collection_date === date && staffIds.has(c.staff_id));
      const verifiedCollections = colsToday
        .filter((c) => c.status === 'verified')
        .reduce((s, c) => s + Number(c.amount || 0), 0);
      const pendingCols = colsToday.filter((c) => c.status === 'pending_verification');
      const pendingCollectionsAmt = pendingCols.reduce((s, c) => s + Number(c.amount || 0), 0);

      const nowIso = new Date().toISOString();
      const staffFollowups = store.data.followups.filter((f) => f.status === 'open' && staffIds.has(f.staff_id));
      const dueToday = staffFollowups.filter((f) => f.due_at.slice(0, 10) === date).length;
      const overdue = staffFollowups.filter((f) => f.due_at < nowIso).length;

      const monthPrefix = date.slice(0, 7);
      const monthlyTargetValue = store.data.sales_targets
        .filter((t) => t.period_start.startsWith(monthPrefix) && staffIds.has(t.staff_id))
        .reduce((s, t) => s + Number(t.target_order_value || 0), 0);
      const monthlyActualValue = store.data.sales_orders
        .filter((o) => o.order_date.startsWith(monthPrefix) && o.status === 'approved' && staffIds.has(o.staff_id))
        .reduce((s, o) => s + Number(o.grand_total || 0), 0);

      const recentActivities = store.data.audit_logs
        .slice()
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .slice(0, 12)
        .map((al) => ({
          id: al.id,
          action: al.action,
          entity_type: al.entity_type,
          entity_id: al.entity_id,
          created_at: al.created_at,
          actor_name: store.data.users.find((u) => u.id === al.actor_id)?.full_name ?? null,
        }));

      const territoryBreakdown = store.data.territories
        .map((t) => {
          const dIds = new Set(store.data.dealers.filter((d) => d.territory_id === t.id).map((d) => d.id));
          const approved_sales = store.data.sales_orders
            .filter((o) => dIds.has(o.dealer_id) && o.status === 'approved')
            .reduce((s, o) => s + Number(o.grand_total || 0), 0);
          const visits = store.data.dealer_visits.filter((v) => dIds.has(v.dealer_id)).length;
          return { territory: t.name, approved_sales, visits };
        })
        .sort((a, b) => b.approved_sales - a.approved_sales);

      res.json({
        data: {
          date,
          staff_total: staffList.length,
          staff_checked_in: checkedIn,
          staff_checked_in_today: totalAttendance,
          planned_visits_total: planItems.length,
          planned_visits_completed: plannedCompleted,
          total_visits: visitsToday.length,
          productive_visits: productiveVisits,
          orders_count: ordersToday.length,
          orders_value: ordersToday.reduce((s, o) => s + Number(o.grand_total || 0), 0),
          approved_orders_count: approvedOrdersToday.length,
          approved_orders_value: approvedOrdersToday.reduce((s, o) => s + Number(o.grand_total || 0), 0),
          pending_orders_count: pendingOrdersToday.length,
          verified_collections: verifiedCollections,
          pending_collections: pendingCollectionsAmt,
          pending_collections_count: pendingCols.length,
          followups_due_today: dueToday,
          followups_overdue: overdue,
          monthly_target_value: monthlyTargetValue,
          monthly_actual_value: monthlyActualValue,
          target_achievement_pct:
            monthlyTargetValue > 0 ? Number(((monthlyActualValue / monthlyTargetValue) * 100).toFixed(1)) : null,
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

      let staff = store.data.users.filter((u) => u.role === 'staff' && u.is_active === 1);
      if (staffId) staff = staff.filter((u) => u.id === staffId);

      const rows = staff.map((s) => {
        const t = s.territory_id ? store.data.territories.find((x) => x.id === s.territory_id) : null;
        const att = store.data.attendance.find((a) => a.user_id === s.id && a.attendance_date === date);
        const vis = store.data.dealer_visits.filter((v) => v.staff_id === s.id && v.check_in_at.slice(0, 10) === date);
        const ord = store.data.sales_orders.filter((o) => o.staff_id === s.id && o.order_date === date);
        const col = store.data.collections.filter((c) => c.staff_id === s.id && c.collection_date === date);

        return {
          staff_id: s.id,
          employee_code: s.employee_code,
          full_name: s.full_name,
          territory_name: t?.name ?? null,
          date,
          attendance_status: att?.status ?? 'absent',
          working_minutes: att?.working_minutes ?? 0,
          gps_exception: att?.exception_status ?? 'none',
          visits_total: vis.length,
          visits_productive: vis.filter((v) => ['productive', 'order_taken', 'collection_done'].includes(v.outcome || '')).length,
          orders_count: ord.length,
          orders_submitted_value: ord.reduce((sum, o) => sum + Number(o.grand_total || 0), 0),
          orders_approved_value: ord.filter((o) => o.status === 'approved').reduce((sum, o) => sum + Number(o.grand_total || 0), 0),
          collections_verified: col.filter((c) => c.status === 'verified').reduce((sum, c) => sum + Number(c.amount || 0), 0),
          collections_pending: col.filter((c) => c.status === 'pending_verification').reduce((sum, c) => sum + Number(c.amount || 0), 0),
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

      let rows = store.data.sales_orders.filter((o) => o.order_date >= from && o.order_date <= to);
      if (staffId) rows = rows.filter((o) => o.staff_id === staffId);
      rows.sort((a, b) => b.order_date.localeCompare(a.order_date));

      res.json({
        data: rows.map((o) => {
          const d = store.data.dealers.find((x) => x.id === o.dealer_id);
          const u = store.data.users.find((x) => x.id === o.staff_id);
          const t = d?.territory_id ? store.data.territories.find((x) => x.id === d.territory_id) : null;
          return {
            ...o,
            dealer_name: d?.business_name ?? '',
            territory_name: t?.name ?? null,
            staff_name: u?.full_name ?? '',
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireAuth, requireRole('owner', 'admin', 'manager', 'accounts'), (req, res) => {
    const type = (req.query.type as string) || 'sales';
    const rows =
      type === 'collections'
        ? store.data.collections.map((c) => ({
            collection_number: c.collection_number,
            collection_date: c.collection_date,
            dealer: store.data.dealers.find((d) => d.id === c.dealer_id)?.business_name ?? '',
            staff: store.data.users.find((u) => u.id === c.staff_id)?.full_name ?? '',
            payment_mode: c.payment_mode,
            reference_no: c.reference_no,
            amount: c.amount,
            status: c.status,
          }))
        : store.data.sales_orders.map((o) => ({
            order_number: o.order_number,
            order_date: o.order_date,
            dealer: store.data.dealers.find((d) => d.id === o.dealer_id)?.business_name ?? '',
            staff: store.data.users.find((u) => u.id === o.staff_id)?.full_name ?? '',
            subtotal: o.subtotal,
            tax_total: o.tax_total,
            grand_total: o.grand_total,
            status: o.status,
          }));

    const headers = rows.length ? Object.keys(rows[0]) : ['no_data'];
    const csv = [
      headers.join(','),
      ...rows.map((r: any) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="viaz-${type}-report.csv"`);
    res.send(csv);
  });

  return router;
}
