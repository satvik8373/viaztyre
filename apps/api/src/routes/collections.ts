import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { createNotification, writeAuditLog } from '../utils/audit.js';
import { getIstDateString } from '../utils/time.js';

const createCollectionSchema = z.object({
  dealer_id: z.string(),
  order_id: z.string().optional().nullable(),
  amount: z.number().positive(),
  collection_date: z.string().optional(),
  payment_mode: z.enum(['cash', 'upi', 'neft_rtgs', 'cheque', 'dd']),
  reference_no: z.string().optional().nullable(),
  proof_url: z.string().optional().nullable(),
  remarks: z.string().optional().nullable(),
  device_recorded_at: z.string().optional(),
});

export function createCollectionsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';

      let rows = store.data.collections.slice();
      if (staffId) rows = rows.filter((c) => c.staff_id === staffId);
      if (status) rows = rows.filter((c) => c.status === status);
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));

      res.json({
        data: rows.slice(0, 200).map((c) => {
          const d = store.data.dealers.find((x) => x.id === c.dealer_id);
          const u = store.data.users.find((x) => x.id === c.staff_id);
          const v = c.verified_by ? store.data.users.find((x) => x.id === c.verified_by) : null;
          return {
            ...c,
            dealer_name: d?.business_name ?? '',
            dealer_code: d?.dealer_code ?? '',
            staff_name: u?.full_name ?? '',
            verified_by_name: v?.full_name ?? null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const idempotencyKey = (req.headers['idempotency-key'] as string) || (req.body.idempotency_key as string) || undefined;
      if (idempotencyKey) {
        const existingIdem = store.data.idempotency_keys.find((k) => k.idempotency_key === idempotencyKey);
        if (existingIdem) {
          res.status(existingIdem.response_status).json(JSON.parse(existingIdem.response_body_json));
          return;
        }
      }

      const body = createCollectionSchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      const collectionNumber = `COL-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const collectionDate = body.collection_date || getIstDateString();

      const created = {
        id,
        collection_number: collectionNumber,
        dealer_id: body.dealer_id,
        staff_id: req.user!.id,
        order_id: body.order_id ?? null,
        amount: body.amount,
        collection_date: collectionDate,
        payment_mode: body.payment_mode,
        reference_no: body.reference_no ?? null,
        proof_url: body.proof_url ?? null,
        remarks: body.remarks ?? null,
        status: 'pending_verification',
        idempotency_key: idempotencyKey ?? null,
        device_recorded_at: body.device_recorded_at ?? now,
        created_at: now,
        updated_at: now,
      };
      store.data.collections.push(created);

      const responsePayload = { data: created };
      if (idempotencyKey) {
        store.data.idempotency_keys.push({
          idempotency_key: idempotencyKey,
          user_id: req.user!.id,
          endpoint: '/api/v1/collections',
          response_status: 201,
          response_body_json: JSON.stringify(responsePayload),
          created_at: now,
        });
      }
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'COLLECTION_SUBMITTED',
        entityType: 'collections',
        entityId: id,
        newValues: { collectionNumber, amount: body.amount, payment_mode: body.payment_mode },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json(responsePayload);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/verify', requireAuth, requireRole('owner', 'admin', 'accounts'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const col = store.data.collections.find((c) => c.id === id);
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'pending_verification') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only pending collections can be verified');
      }

      const now = new Date().toISOString();
      col.status = 'verified';
      col.verified_by = req.user!.id;
      col.verified_at = now;
      col.updated_at = now;
      store.save();

      createNotification(
        store,
        col.staff_id,
        'collection_verified',
        `Collection ${col.collection_number} Verified`,
        `Rs ${col.amount.toLocaleString('en-IN')} has been verified by accounts.`,
        'collections',
        id,
      );
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'COLLECTION_VERIFIED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: 'pending_verification' },
        newValues: { status: 'verified' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: col });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reject', requireAuth, requireRole('owner', 'admin', 'accounts'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const col = store.data.collections.find((c) => c.id === id);
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'pending_verification') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only pending collections can be rejected');
      }

      const now = new Date().toISOString();
      col.status = 'rejected';
      col.verified_by = req.user!.id;
      col.verified_at = now;
      col.review_reason = reason;
      col.updated_at = now;
      store.save();

      createNotification(store, col.staff_id, 'collection_rejected', `Collection ${col.collection_number} Rejected`, `Reason: ${reason}`, 'collections', id);
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'COLLECTION_REJECTED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: 'pending_verification' },
        newValues: { status: 'rejected', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: col });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reverse', requireAuth, requireRole('owner', 'accounts'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(5) }).parse(req.body);
      const col = store.data.collections.find((c) => c.id === id);
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'verified') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only verified collections can be reversed');
      }

      const now = new Date().toISOString();
      col.status = 'reversed';
      col.reversed_by = req.user!.id;
      col.reversed_at = now;
      col.reversal_reason = reason;
      col.updated_at = now;
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'COLLECTION_REVERSED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: 'verified' },
        newValues: { status: 'reversed', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: col });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
