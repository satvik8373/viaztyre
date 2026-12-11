import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createCollectionsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';

      let sql = `
        SELECT c.*, d.business_name AS dealer_name, d.dealer_code, u.full_name AS staff_name,
               v.full_name AS verified_by_name
        FROM collections c
        JOIN dealers d ON c.dealer_id = d.id
        JOIN users u ON c.staff_id = u.id
        LEFT JOIN users v ON c.verified_by = v.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND c.staff_id = ?`;
        params.push(staffId);
      }
      if (status) {
        sql += ` AND c.status = ?`;
        params.push(status);
      }
      sql += ` ORDER BY c.created_at DESC LIMIT 200`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const idempotencyKey = (req.headers['idempotency-key'] as string) || (req.body.idempotency_key as string) || undefined;
      if (idempotencyKey) {
        const existingIdem = db
          .prepare(`SELECT response_status, response_body_json FROM idempotency_keys WHERE idempotency_key = ?`)
          .get(idempotencyKey) as { response_status: number; response_body_json: string } | undefined;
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

      db.prepare(
        `INSERT INTO collections (id, collection_number, dealer_id, staff_id, order_id, amount, collection_date, payment_mode, reference_no, proof_url, remarks, status, idempotency_key, device_recorded_at, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending_verification', ?, ?, ?, ?)`,
      ).run(
        id,
        collectionNumber,
        body.dealer_id,
        req.user!.id,
        body.order_id ?? null,
        body.amount,
        collectionDate,
        body.payment_mode,
        body.reference_no ?? null,
        body.proof_url ?? null,
        body.remarks ?? null,
        idempotencyKey ?? null,
        body.device_recorded_at ?? now,
        now,
        now,
      );

      const created = db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id);
      const responsePayload = { data: created };

      if (idempotencyKey) {
        db.prepare(
          `INSERT INTO idempotency_keys (idempotency_key, user_id, endpoint, response_status, response_body_json, created_at)
           VALUES (?, ?, '/api/v1/collections', 201, ?, ?)`,
        ).run(idempotencyKey, req.user!.id, JSON.stringify(responsePayload), now);
      }

      writeAuditLog(db, {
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
      const col = db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) as
        | { status: string; staff_id: string; collection_number: string; amount: number }
        | undefined;
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'pending_verification') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only pending collections can be verified');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE collections SET status = 'verified', verified_by = ?, verified_at = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        now,
        id,
      );

      createNotification(
        db,
        col.staff_id,
        'collection_verified',
        `Collection ${col.collection_number} Verified`,
        `Rs ${col.amount.toLocaleString('en-IN')} has been verified by accounts.`,
        'collections',
        id,
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'COLLECTION_VERIFIED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: col.status },
        newValues: { status: 'verified' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reject', requireAuth, requireRole('owner', 'admin', 'accounts'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const col = db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) as
        | { status: string; staff_id: string; collection_number: string }
        | undefined;
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'pending_verification') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only pending collections can be rejected');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE collections SET status = 'rejected', verified_by = ?, verified_at = ?, review_reason = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        reason,
        now,
        id,
      );

      createNotification(
        db,
        col.staff_id,
        'collection_rejected',
        `Collection ${col.collection_number} Rejected`,
        `Reason: ${reason}`,
        'collections',
        id,
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'COLLECTION_REJECTED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: col.status },
        newValues: { status: 'rejected', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reverse', requireAuth, requireRole('owner', 'accounts'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(5) }).parse(req.body);
      const col = db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) as { status: string } | undefined;
      if (!col) throw new ApiError(404, 'NOT_FOUND', 'Collection not found');
      if (col.status !== 'verified') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only verified collections can be reversed');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE collections SET status = 'reversed', reversed_by = ?, reversed_at = ?, reversal_reason = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        reason,
        now,
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'COLLECTION_REVERSED',
        entityType: 'collections',
        entityId: id,
        oldValues: { status: 'verified' },
        newValues: { status: 'reversed', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM collections WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
