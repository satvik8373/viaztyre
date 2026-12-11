import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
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

export function createOrdersRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const staffId = resolveScopedStaffId(req.user!, req.query.staffId as string | undefined);
      const status = (req.query.status as string) || '';
      const dealerId = (req.query.dealerId as string) || '';

      let rows = store.data.sales_orders.slice();
      if (staffId) rows = rows.filter((o) => o.staff_id === staffId);
      if (status) rows = rows.filter((o) => o.status === status);
      if (dealerId) rows = rows.filter((o) => o.dealer_id === dealerId);
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));

      res.json({
        data: rows.slice(0, 200).map((o) => {
          const d = store.data.dealers.find((x) => x.id === o.dealer_id);
          const u = store.data.users.find((x) => x.id === o.staff_id);
          const t = d?.territory_id ? store.data.territories.find((x) => x.id === d.territory_id) : null;
          return {
            ...o,
            dealer_name: d?.business_name ?? '',
            dealer_code: d?.dealer_code ?? '',
            staff_name: u?.full_name ?? '',
            territory_name: t?.name ?? null,
          };
        }),
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const order = store.data.sales_orders.find((o) => o.id === id);
      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (req.user!.role === 'staff' && order.staff_id !== req.user!.id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot view another staff member order');
      }

      const d = store.data.dealers.find((x) => x.id === order.dealer_id);
      const u = store.data.users.find((x) => x.id === order.staff_id);
      const items = store.data.sales_order_items
        .filter((oi) => oi.order_id === id)
        .map((oi) => {
          const p = store.data.products.find((x) => x.id === oi.product_id);
          return {
            ...oi,
            product_code: p?.product_code ?? '',
            product_name: p?.name ?? '',
            tyre_size: p?.tyre_size ?? '',
            unit: p?.unit ?? '',
          };
        });

      res.json({
        data: {
          ...order,
          dealer_name: d?.business_name ?? '',
          dealer_gstin: d?.gstin ?? null,
          staff_name: u?.full_name ?? '',
          items,
        },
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

      const body = createOrderSchema.parse(req.body);
      const dealer = store.data.dealers.find((d) => d.id === body.dealer_id);
      if (!dealer || dealer.status !== 'active') {
        throw new ApiError(400, 'INVALID_DEALER', 'Order can only be placed for an active dealer');
      }

      let subtotal = 0;
      let discountTotal = 0;
      let taxTotal = 0;

      const computedLines = body.items.map((item) => {
        const prod = store.data.products.find((p) => p.id === item.product_id);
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
          id: uuidv4(),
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
      const autoApproveThreshold = getSetting<number>(store, 'order_auto_approve_threshold', 0);
      const status = !body.submit_immediately
        ? 'draft'
        : autoApproveThreshold > 0 && grandTotal <= autoApproveThreshold
          ? 'approved'
          : 'submitted';

      const id = uuidv4();
      const now = new Date().toISOString();
      const orderNumber = `ORD-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`;
      const orderDate = body.order_date || getIstDateString();

      const created = {
        id,
        order_number: orderNumber,
        dealer_id: body.dealer_id,
        staff_id: req.user!.id,
        visit_id: body.visit_id ?? null,
        order_date: orderDate,
        subtotal,
        discount_total: discountTotal,
        tax_total: taxTotal,
        grand_total: grandTotal,
        reference_no: body.reference_no ?? null,
        notes: body.notes ?? null,
        status,
        idempotency_key: idempotencyKey ?? null,
        device_recorded_at: body.device_recorded_at ?? now,
        submitted_at: body.submit_immediately ? now : null,
        created_at: now,
        updated_at: now,
      };
      store.data.sales_orders.push(created);
      for (const line of computedLines) {
        store.data.sales_order_items.push({ ...line, order_id: id });
      }

      const responsePayload = { data: { ...created, items: computedLines } };

      if (idempotencyKey) {
        store.data.idempotency_keys.push({
          idempotency_key: idempotencyKey,
          user_id: req.user!.id,
          endpoint: '/api/v1/orders',
          response_status: 201,
          response_body_json: JSON.stringify(responsePayload),
          created_at: now,
        });
      }
      store.save();

      if (status === 'submitted' && req.user!.manager_id) {
        createNotification(
          store,
          req.user!.manager_id,
          'order_submitted',
          `Order ${orderNumber} Submitted`,
          `${req.user!.full_name} submitted order ${orderNumber} for Rs ${grandTotal.toLocaleString('en-IN')}.`,
          'sales_orders',
          id,
        );
      }

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ORDER_CREATED',
        entityType: 'sales_orders',
        entityId: id,
        newValues: { orderNumber, grandTotal, status },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json(responsePayload);
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const order = store.data.sales_orders.find((o) => o.id === id);
      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (order.status !== 'submitted') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only submitted orders can be approved');
      }

      const now = new Date().toISOString();
      order.status = 'approved';
      order.reviewed_by = req.user!.id;
      order.reviewed_at = now;
      order.updated_at = now;
      store.save();

      createNotification(store, order.staff_id, 'order_approved', `Order ${order.order_number} Approved`, 'Your submitted order has been approved.', 'sales_orders', id);
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ORDER_APPROVED',
        entityType: 'sales_orders',
        entityId: id,
        oldValues: { status: 'submitted' },
        newValues: { status: 'approved' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reject', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const order = store.data.sales_orders.find((o) => o.id === id);
      if (!order) throw new ApiError(404, 'NOT_FOUND', 'Order not found');
      if (order.status !== 'submitted') {
        throw new ApiError(409, 'INVALID_STATUS', 'Only submitted orders can be rejected');
      }

      const now = new Date().toISOString();
      order.status = 'rejected';
      order.reviewed_by = req.user!.id;
      order.reviewed_at = now;
      order.review_reason = reason;
      order.updated_at = now;
      store.save();

      createNotification(store, order.staff_id, 'order_rejected', `Order ${order.order_number} Rejected`, `Reason: ${reason}`, 'sales_orders', id);
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ORDER_REJECTED',
        entityType: 'sales_orders',
        entityId: id,
        oldValues: { status: 'submitted' },
        newValues: { status: 'rejected', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: order });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/cancel', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const { reason } = z.object({ reason: z.string().min(3) }).parse(req.body);
      const order = store.data.sales_orders.find((o) => o.id === id);
      if (order) {
        const now = new Date().toISOString();
        order.status = 'cancelled';
        order.cancelled_by = req.user!.id;
        order.cancelled_at = now;
        order.cancel_reason = reason;
        order.updated_at = now;
        store.save();
      }
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'ORDER_CANCELLED',
        entityType: 'sales_orders',
        entityId: id,
        newValues: { status: 'cancelled', reason },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: order });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
