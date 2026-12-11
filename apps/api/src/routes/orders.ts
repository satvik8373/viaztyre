import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, resolveScopedStaffId, type AuthedRequest } from '../middleware/auth.js';
import { createNotification, getSetting, writeAuditLog } from '../utils/audit.js';
import { getIstDateString } from '../utils/time.js';

const orderItemSchema = z.object({
  product_id: z.string(),
  quantity: z.number().int().positive(),
  unit_rate: z.number().min(0).optional(),
  discount_amount: z.number().min(0).default(0),
});

const createOrderSchema = z.object({
  dealer_id: z.string(),
  visit_id: z.string().optional().nullable(),
  order_date: z.string().optional(),
  reference_no: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  submit_immediately: z.boolean().default(true),
  device_recorded_at: z.string().optional(),
  items: z.array(orderItemSchema).min(1),
});

export function createOrdersRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';
      const dealerId = (req.query.dealerId as string) || '';

      let sql = `
        SELECT o.*, d.business_name AS dealer_name, d.dealer_code, u.full_name AS staff_name, t.name AS territory_name
        FROM sales_orders o
        JOIN dealers d ON o.dealer_id = d.id
        JOIN users u ON o.staff_id = u.id
        LEFT JOIN territories t ON d.territory_id = t.id
        WHERE 1=1
      `;
      const params: string[] = [];
      if (staffId) {
        sql += ` AND o.staff_id = ?`;
        params.push(staffId);
      }
      if (status) {
        sql += ` AND o.status = ?`;
        params.push(status);
      }
      if (dealerId) {
        sql += ` AND o.dealer_id = ?`;
        params.push(dealerId);
      }
      sql += ` ORDER BY o.created_at DESC LIMIT 200`;
      res.json({ data: db.prepare(sql).all(...params) });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const order = db
        .prepare(
          `SELECT o.*, d.business_name AS dealer_name, d.gstin AS dealer_gstin, u.full_name AS staff_name
           FROM sales_orders o
           JOIN dealers d ON o.dealer_id = d.id
           JOIN users u ON o.staff_id = u.id
           WHERE o.id = ?`,
        )
        .get(String(req.params.id)) as Record<string, unknown> | undefined;

      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (req.user!.role === 'staff' && order.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot view another staff member order');
      }

      const items = db
        .prepare(
          `SELECT oi.*, p.product_code, p.name AS product_name, p.tyre_size, p.unit
           FROM sales_order_items oi
           JOIN products p ON oi.product_id = p.id
           WHERE oi.order_id = ?`,
        )
        .all(String(req.params.id));

      res.json({ data: { ...order, items } });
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

      const body = createOrderSchema.parse(req.body);
      const dealer = db.prepare(`SELECT id, status FROM dealers WHERE id = ?`).get(body.dealer_id) as
        | { id: string; status: string }
        | undefined;
      if (!dealer || dealer.status !== 'active') {
        throw new ApiError(400, 'INVALID_DEALER', 'Order can only be placed for an active dealer');
      }

      const productStmt = db.prepare(`SELECT id, base_rate, gst_rate, is_active FROM products WHERE id = ?`);
      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;

      const computedLines = body.items.map((item) => {
        const prod = productStmt.get(item.product_id) as
          | { id: string; base_rate: number; gst_rate: number; is_active: number }
          | undefined;
        if (!prod || !prod.is_active) {
          throw new ApiError(400, 'INACTIVE_PRODUCT', `Product ${item.product_id} is inactive or does not exist`);
        }
        const rate = item.unit_rate ?? prod.base_rate;
        const gross = Number((item.quantity * rate).toFixed(2));
        const discount = Math.min(gross, item.discount_amount);
        const taxable = gross - discount;
        const taxAmount = Number(((taxable * prod.gst_rate) / 100).toFixed(2));
        const lineTotal = Number((taxable + taxAmount).toFixed(2));

        subtotal += gross;
        discountTotal += discount;
        taxTotal += taxAmount;

        return {
          product_id: prod.id,
          quantity: item.quantity,
          unit_rate: rate,
          discount_amount: discount,
          tax_rate: prod.gst_rate,
          tax_amount: taxAmount,
          line_total: lineTotal,
        };
      });

      const grandTotal = Number((subtotal - discountTotal + taxTotal).toFixed(2));
      const autoApproveThreshold = getSetting<number>(db, 'order_auto_approve_threshold', 0);
      const status = !body.submit_immediately
        ? 'draft'
        : autoApproveThreshold > 0 && grandTotal <= autoApproveThreshold
          ? 'approved'
          : 'submitted';

      const id = uuidv4();
      const now = new Date().toISOString();
      const orderNumber = `ORD-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const orderDate = body.order_date || getIstDateString();

      db.exec('BEGIN IMMEDIATE');
      try {
        db.prepare(
          `INSERT INTO sales_orders (id, order_number, dealer_id, staff_id, visit_id, order_date, subtotal, discount_total, tax_total, grand_total, reference_no, notes, status, idempotency_key, device_recorded_at, submitted_at, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        ).run(
          id,
          orderNumber,
          body.dealer_id,
          req.user!.id,
          body.visit_id ?? null,
          orderDate,
          subtotal,
          discountTotal,
          taxTotal,
          grandTotal,
          body.reference_no ?? null,
          body.notes ?? null,
          status,
          idempotencyKey ?? null,
          body.device_recorded_at ?? now,
          body.submit_immediately ? now : null,
          now,
          now,
        );

        const insertLine = db.prepare(
          `INSERT INTO sales_order_items (id, order_id, product_id, quantity, unit_rate, discount_amount, tax_rate, tax_amount, line_total)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        );
        for (const line of computedLines) {
          insertLine.run(
            uuidv4(),
            id,
            line.product_id,
            line.quantity,
            line.unit_rate,
            line.discount_amount,
            line.tax_rate,
            line.tax_amount,
            line.line_total,
          );
        }

        const created = db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id);
        const responsePayload = { data: { ...(created as object), items: computedLines } };

        if (idempotencyKey) {
          db.prepare(
            `INSERT INTO idempotency_keys (idempotency_key, user_id, endpoint, response_status, response_body_json, created_at)
             VALUES (?, ?, '/api/v1/orders', 201, ?, ?)`,
          ).run(idempotencyKey, req.user!.id, JSON.stringify(responsePayload), now);
        }

        if (status === 'submitted' && req.user!.manager_id) {
          createNotification(
            db,
            req.user!.manager_id,
            'order_submitted',
            `Order ${orderNumber} Submitted`,
            `${req.user!.full_name} submitted order ${orderNumber} for Rs ${grandTotal.toLocaleString('en-IN')}.`,
            'sales_orders',
            id,
          );
        }

        writeAuditLog(db, {
          actorId: req.user!.id,
          action: 'ORDER_CREATED',
          entityType: 'sales_orders',
          entityId: id,
          newValues: { orderNumber, grandTotal, status },
          ipAddress: req.ip,
          correlationId: req.correlationId,
        });

        db.exec('COMMIT');
        res.status(201).json(responsePayload);
      } catch (txErr) {
        db.exec('ROLLBACK');
        throw txErr;
      }
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const order = db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id) as
        | { status: string; staff_id: string; order_number: string }
        | undefined;
      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (order.status !== 'submitted') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only submitted orders can be approved');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE sales_orders SET status = 'approved', reviewed_by = ?, reviewed_at = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        now,
        id,
      );

      createNotification(db, order.staff_id, 'order_approved', `Order ${order.order_number} Approved`, 'Your submitted order has been approved.', 'sales_orders', id);
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'ORDER_APPROVED',
        entityType: 'sales_orders',
        entityId: id,
        oldValues: { status: order.status },
        newValues: { status: 'approved' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reject', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const order = db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id) as
        | { status: string; staff_id: string; order_number: string }
        | undefined;
      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (order.status !== 'submitted') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only submitted orders can be rejected');
      }

      const now = new Date().toISOString();
      db.prepare(`UPDATE sales_orders SET status = 'rejected', reviewed_by = ?, reviewed_at = ?, review_reason = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        reason,
        now,
        id,
      );

      createNotification(
        db,
        order.staff_id,
        'order_rejected',
        `Order ${order.order_number} Rejected`,
        `Reason: ${reason}`,
        'sales_orders',
        id,
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'ORDER_REJECTED',
        entityType: 'sales_orders',
        entityId: id,
        oldValues: { status: order.status },
        newValues: { status: 'rejected', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const now = new Date().toISOString();
      db.prepare(`UPDATE sales_orders SET status = 'cancelled', cancelled_by = ?, cancelled_at = ?, cancel_reason = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        reason,
        now,
        id,
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'ORDER_CANCELLED',
        entityType: 'sales_orders',
        entityId: id,
        newValues: { status: 'cancelled', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: db.prepare(`SELECT * FROM sales_orders WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
