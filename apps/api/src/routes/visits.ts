import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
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

export function createVisitsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const dealerId = (req.query.dealerId as string) || '';
      const status = (req.query.status as string) || '';

      let rows = store.data.dealer_visits.slice();
      if (staffId) rows = rows.filter((v) => v.staff_id === staffId);
      if (dealerId) rows = rows.filter((v) => v.dealer_id === dealerId);
      if (status) rows = rows.filter((v) => v.status === status);
      rows.sort((a, b) => b.check_in_at.localeCompare(a.check_in_at));

      res.json({
        data: rows.slice(0, 200).map((v) => {
          const d = store.data.dealers.find((x) => x.id === v.dealer_id);
          const u = store.data.users.find((x) => x.id === v.staff_id);
          return { ...v, dealer_name: d?.business_name ?? '', dealer_city: d?.city ?? '', staff_name: u?.full_name ?? '' };
        }),
      });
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
      const activeVisit = store.data.dealer_visits.find(
        (v) => v.staff_id === req.user!.id && v.status === 'in_progress',
      );
      if (activeVisit) {
        throw new ApiError(409, 'ACTIVE_VISIT_EXISTS', 'Please submit or check out of your current dealer visit first');
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      const created = {
        id,
        staff_id: req.user!.id,
        dealer_id: body.dealer_id,
        tour_plan_item_id: body.tour_plan_item_id ?? null,
        is_planned: body.is_planned ? 1 : 0,
        unplanned_reason: body.unplanned_reason ?? null,
        check_in_at: now,
        check_in_lat: body.latitude ?? null,
        check_in_lng: body.longitude ?? null,
        check_in_accuracy_m: body.accuracy_m ?? null,
        check_out_at: null,
        purpose: body.purpose,
        outcome: null,
        notes: null,
        status: 'in_progress',
        created_at: now,
        updated_at: now,
      };
      store.data.dealer_visits.push(created);
      store.save();

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/check-out', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const visit = store.data.dealer_visits.find((v) => v.id === id);
      if (!visit) throw new ApiError(404, 'NOT_FOUND', 'Visit not found');
      if (req.user!.role === 'staff' && visit.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot modify another staff visit');
      }
      const now = new Date().toISOString();
      visit.check_out_at = now;
      visit.updated_at = now;
      store.save();
      res.json({ data: visit });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/submit', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const visit = store.data.dealer_visits.find((v) => v.id === id);
      if (!visit) throw new ApiError(404, 'NOT_FOUND', 'Visit not found');
      if (req.user!.role === 'staff' && visit.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot submit another staff visit');
      }
      if (visit.status !== 'in_progress') {
        throw new ApiError(409, 'VISIT_IMMUTABLE', 'Submitted visit is immutable; use manager review workflow for corrections');
      }

      const body = visitSubmitSchema.parse(req.body);
      const now = new Date().toISOString();

      Object.assign(visit, {
        outcome: body.outcome,
        notes: body.notes ?? null,
        attachment_url: body.attachment_url ?? null,
        next_followup_at: body.next_followup_at ?? null,
        check_out_at: visit.check_out_at || now,
        status: 'submitted',
        submitted_at: now,
        updated_at: now,
      });

      if (visit.tour_plan_item_id) {
        const tpi = store.data.tour_plan_items.find((x) => x.id === visit.tour_plan_item_id);
        if (tpi) {
          tpi.status = 'visited';
          tpi.updated_at = now;
        }
      }

      if (body.next_followup_at) {
        store.data.followups.push({
          id: uuidv4(),
          dealer_id: visit.dealer_id,
          staff_id: visit.staff_id,
          visit_id: id,
          subject: `Follow-up from visit (${body.outcome})`,
          notes: body.notes ?? null,
          due_at: body.next_followup_at,
          status: 'open',
          created_by: req.user!.id,
          created_at: now,
          updated_at: now,
        });
      }
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'VISIT_SUBMITTED',
        entityType: 'dealer_visits',
        entityId: id,
        newValues: { outcome: body.outcome },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: visit });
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
      const visit = store.data.dealer_visits.find((v) => v.id === id);
      if (visit) {
        const now = new Date().toISOString();
        visit.status = status;
        visit.reviewed_by = req.user!.id;
        visit.reviewed_at = now;
        visit.review_reason = reason;
        visit.updated_at = now;
        store.save();
      }
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: `VISIT_${status.toUpperCase()}`,
        entityType: 'dealer_visits',
        entityId: id,
        newValues: { status, reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: visit });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
