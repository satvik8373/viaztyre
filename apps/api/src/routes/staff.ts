import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createStaffRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res) => {
    const search = (req.query.search as string) || '';
    const role = (req.query.role as string) || '';
    const territoryId = (req.query.territoryId as string) || '';
    const active = req.query.active as string | undefined;

    let sql = `
      SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role, u.permissions_json,
             u.manager_id, m.full_name AS manager_name, u.territory_id, t.name AS territory_name,
             u.is_active, u.work_window_start, u.work_window_end, u.created_at
      FROM users u
      LEFT JOIN users m ON u.manager_id = m.id
      LEFT JOIN territories t ON u.territory_id = t.id
      WHERE 1=1
    `;
    const params: (string | number)[] = [];

    if (req.user!.role === 'staff') {
      sql += ` AND u.id = ?`;
      params.push(req.user!.id);
    } else if (req.user!.role === 'manager') {
      sql += ` AND (u.manager_id = ? OR u.id = ?)`;
      params.push(req.user!.id, req.user!.id);
    }

    if (search) {
      sql += ` AND (lower(u.full_name) LIKE lower(?) OR lower(u.employee_code) LIKE lower(?) OR u.phone LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (role) {
      sql += ` AND u.role = ?`;
      params.push(role);
    }
    if (territoryId) {
      sql += ` AND u.territory_id = ?`;
      params.push(territoryId);
    }
    if (active === 'true' || active === '1') {
      sql += ` AND u.is_active = 1`;
    } else if (active === 'false' || active === '0') {
      sql += ` AND u.is_active = 0`;
    }

    sql += ` ORDER BY u.created_at DESC`;
    const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;
    res.json({
      data: rows.map((r) => ({
        ...r,
        permissions: JSON.parse((r.permissions_json as string) || '[]'),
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
      const hash = bcrypt.hashSync(body.password, 10);

      db.prepare(
        `INSERT INTO users (id, employee_code, full_name, email, phone, password_hash, role, permissions_json, manager_id, territory_id, is_active, work_window_start, work_window_end, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`,
      ).run(
        id,
        body.employee_code,
        body.full_name,
        body.email,
        body.phone,
        hash,
        body.role,
        JSON.stringify(body.permissions),
        body.manager_id ?? null,
        body.territory_id ?? null,
        body.work_window_start,
        body.work_window_end,
        now,
        now,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'STAFF_CREATED',
        entityType: 'users',
        entityId: id,
        newValues: { ...body, password: '[REDACTED]' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const created = db.prepare(`SELECT id, employee_code, full_name, email, phone, role, territory_id, manager_id, is_active FROM users WHERE id = ?`).get(id);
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
      const user = db
        .prepare(
          `SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role, u.permissions_json,
                  u.manager_id, m.full_name AS manager_name, u.territory_id, t.name AS territory_name,
                  u.is_active, u.work_window_start, u.work_window_end, u.created_at
           FROM users u
           LEFT JOIN users m ON u.manager_id = m.id
           LEFT JOIN territories t ON u.territory_id = t.id
           WHERE u.id = ?`,
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!user) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found');

      const attendance = db.prepare(`SELECT * FROM attendance WHERE user_id = ? ORDER BY attendance_date DESC LIMIT 20`).all(id);
      const visits = db
        .prepare(
          `SELECT v.*, d.business_name AS dealer_name FROM dealer_visits v JOIN dealers d ON v.dealer_id = d.id WHERE v.staff_id = ? ORDER BY v.check_in_at DESC LIMIT 20`,
        )
        .all(id);
      const orders = db
        .prepare(
          `SELECT o.*, d.business_name AS dealer_name FROM sales_orders o JOIN dealers d ON o.dealer_id = d.id WHERE o.staff_id = ? ORDER BY o.created_at DESC LIMIT 20`,
        )
        .all(id);
      const collections = db
        .prepare(
          `SELECT c.*, d.business_name AS dealer_name FROM collections c JOIN dealers d ON c.dealer_id = d.id WHERE c.staff_id = ? ORDER BY c.created_at DESC LIMIT 20`,
        )
        .all(id);

      res.json({
        data: {
          ...user,
          permissions: JSON.parse((user.permissions_json as string) || '[]'),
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
      const existing = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Staff member not found');

      const body = updateStaffSchema.parse(req.body);
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE users SET
          employee_code = COALESCE(?, employee_code),
          full_name = COALESCE(?, full_name),
          email = COALESCE(?, email),
          phone = COALESCE(?, phone),
          role = COALESCE(?, role),
          permissions_json = COALESCE(?, permissions_json),
          manager_id = ?,
          territory_id = ?,
          work_window_start = COALESCE(?, work_window_start),
          work_window_end = COALESCE(?, work_window_end),
          updated_at = ?
         WHERE id = ?`,
      ).run(
        body.employee_code ?? null,
        body.full_name ?? null,
        body.email ?? null,
        body.phone ?? null,
        body.role ?? null,
        body.permissions ? JSON.stringify(body.permissions) : null,
        body.manager_id !== undefined ? body.manager_id : (existing.manager_id as string | null),
        body.territory_id !== undefined ? body.territory_id : (existing.territory_id as string | null),
        body.work_window_start ?? null,
        body.work_window_end ?? null,
        now,
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'STAFF_UPDATED',
        entityType: 'users',
        entityId: id,
        oldValues: { role: existing.role, territory_id: existing.territory_id, manager_id: existing.manager_id },
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const updated = db.prepare(`SELECT id, employee_code, full_name, email, phone, role, territory_id, manager_id, is_active FROM users WHERE id = ?`).get(id);
      res.json({ data: updated });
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
      const now = new Date().toISOString();
      db.prepare(`UPDATE users SET is_active = 0, updated_at = ? WHERE id = ?`).run(now, id);
      db.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).run(now, id);
      writeAuditLog(db, {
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
      const now = new Date().toISOString();
      db.prepare(`UPDATE users SET is_active = 1, updated_at = ? WHERE id = ?`).run(now, id);
      writeAuditLog(db, {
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
