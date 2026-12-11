import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const createStaffSchema = z.object({
  employee_code: z.string().min(2),
  full_name: z.string().min(2),
  email: z.string().email(),
  phone: z.string().min(8),
  password: z.string().min(6).default('Viaz@2026'),
  role: z.enum(['owner', 'admin', 'manager', 'staff', 'accounts']),
  permissions: z.array(z.string()).default([]),
  manager_id: z.string().nullable().optional(),
  territory_id: z.string().nullable().optional(),
  work_window_start: z.string().default('09:00'),
  work_window_end: z.string().default('19:30'),
});

const updateStaffSchema = createStaffSchema.partial().omit({ password: true });

export function createStaffRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req: AuthedRequest, res) => {
    const search = ((req.query.search as string) || '').toLowerCase();
    const role = (req.query.role as string) || '';
    const territoryId = (req.query.territoryId as string) || '';
    const active = req.query.active as string | undefined;

    let rows = store.data.users.slice();
    if (req.user!.role === 'staff') {
      rows = rows.filter((u) => u.id === req.user!.id);
    } else if (req.user!.role === 'manager') {
      rows = rows.filter((u) => u.manager_id === req.user!.id || u.id === req.user!.id);
    }
    if (search) {
      rows = rows.filter(
        (u) =>
          u.full_name.toLowerCase().includes(search) ||
          u.employee_code.toLowerCase().includes(search) ||
          u.phone.includes(search),
      );
    }
    if (role) rows = rows.filter((u) => u.role === role);
    if (territoryId) rows = rows.filter((u) => u.territory_id === territoryId);
    if (active === 'true' || active === '1') rows = rows.filter((u) => u.is_active === 1);
    else if (active === 'false' || active === '0') rows = rows.filter((u) => u.is_active === 0);

    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json({
      data: rows.map((u) => ({
        ...u,
        manager_name: store.data.users.find((m) => m.id === u.manager_id)?.full_name ?? null,
        territory_name: store.data.territories.find((t) => t.id === u.territory_id)?.name ?? null,
        permissions: JSON.parse(u.permissions_json || '[]'),
      })),
    });
  });

  router.post('/', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const body = createStaffSchema.parse(req.body);
      if (body.role === 'owner' && req.user!.role !== 'owner') {
        throw new ApiError(403, 'FORBIDDEN', 'Only owner can create an owner account');
      }
      const id = uuidv4();
      const now = new Date().toISOString();
      const created = {
        id,
        employee_code: body.employee_code,
        full_name: body.full_name,
        email: body.email,
        phone: body.phone,
        password_hash: bcrypt.hashSync(body.password, 10),
        role: body.role,
        permissions_json: JSON.stringify(body.permissions),
        manager_id: body.manager_id ?? null,
        territory_id: body.territory_id ?? null,
        is_active: 1,
        work_window_start: body.work_window_start,
        work_window_end: body.work_window_end,
        created_at: now,
        updated_at: now,
      };
      store.data.users.push(created);
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'STAFF_CREATED',
        entityType: 'users',
        entityId: id,
        newValues: { ...body, password: '[REDACTED]' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      if (req.user!.role === 'staff' && req.user!.id !== id) {
        throw new ApiError(403, 'FORBIDDEN', 'Cannot view another staff member profile');
      }
      const user = store.data.users.find((u) => u.id === id);
      if (!user) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found');

      const attendance = store.data.attendance.filter((a) => a.user_id === id).slice(0, 20);
      const visits = store.data.dealer_visits
        .filter((v) => v.staff_id === id)
        .map((v) => ({ ...v, dealer_name: store.data.dealers.find((d) => d.id === v.dealer_id)?.business_name ?? '' }))
        .slice(0, 20);
      const orders = store.data.sales_orders
        .filter((o) => o.staff_id === id)
        .map((o) => ({ ...o, dealer_name: store.data.dealers.find((d) => d.id === o.dealer_id)?.business_name ?? '' }))
        .slice(0, 20);
      const collections = store.data.collections
        .filter((c) => c.staff_id === id)
        .map((c) => ({ ...c, dealer_name: store.data.dealers.find((d) => d.id === c.dealer_id)?.business_name ?? '' }))
        .slice(0, 20);

      res.json({
        data: {
          ...user,
          manager_name: store.data.users.find((m) => m.id === user.manager_id)?.full_name ?? null,
          territory_name: store.data.territories.find((t) => t.id === user.territory_id)?.name ?? null,
          permissions: JSON.parse(user.permissions_json || '[]'),
          attendance,
          visits,
          orders,
          collections,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = store.data.users.find((u) => u.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found');

      const body = updateStaffSchema.parse(req.body);
      Object.assign(existing, {
        ...body,
        permissions_json: body.permissions ? JSON.stringify(body.permissions) : existing.permissions_json,
        updated_at: new Date().toISOString(),
      });
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'STAFF_UPDATED',
        entityType: 'users',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: existing });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/deactivate', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      if (id === req.user!.id) {
        throw new ApiError(400, 'CANNOT_SELF_DEACTIVATE', 'You cannot deactivate your own account');
      }
      const user = store.data.users.find((u) => u.id === id);
      if (user) {
        const now = new Date().toISOString();
        user.is_active = 0;
        user.updated_at = now;
        for (const s of store.data.sessions) {
          if (s.user_id === id && !s.revoked_at) s.revoked_at = now;
        }
        store.save();
      }
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'STAFF_DEACTIVATED',
        entityType: 'users',
        entityId: id,
        newValues: { is_active: 0 },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/reactivate', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const user = store.data.users.find((u) => u.id === id);
      if (user) {
        user.is_active = 1;
        user.updated_at = new Date().toISOString();
        store.save();
      }
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'STAFF_REACTIVATED',
        entityType: 'users',
        entityId: id,
        newValues: { is_active: 1 },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
