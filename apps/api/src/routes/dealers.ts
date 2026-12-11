import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const dealerSchema = z.object({
  dealer_code: z.string().min(2).optional(),
  business_name: z.string().min(2),
  dealer_type: z.enum(['distributor', 'retailer', 'fleet', 'prospect']).default('retailer'),
  contact_name: z.string().min(2),
  phone: z.string().min(8),
  email: z.string().email().optional().nullable().or(z.literal('')),
  gstin: z.string().optional().nullable(),
  address_line: z.string().min(3),
  city: z.string().min(2),
  state: z.string().default('Gujarat'),
  pincode: z.string().optional().nullable(),
  latitude: z.number().optional().nullable(),
  longitude: z.number().optional().nullable(),
  territory_id: z.string().optional().nullable(),
  assigned_staff_id: z.string().optional().nullable(),
  status: z.enum(['active', 'prospect', 'inactive', 'rejected']).optional(),
  manual_balance: z.number().default(0),
  notes: z.string().optional().nullable(),
});

export function createDealersRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req: AuthedRequest, res) => {
    const search = (req.query.search as string) || '';
    const territoryId = (req.query.territoryId as string) || '';
    const status = (req.query.status as string) || '';
    const dealerType = (req.query.type as string) || '';

    let sql = `
      SELECT d.*, t.name AS territory_name, u.full_name AS assigned_staff_name
      FROM dealers d
      LEFT JOIN territories t ON d.territory_id = t.id
      LEFT JOIN users u ON d.assigned_staff_id = u.id
      WHERE 1=1
    `;
    const params: string[] = [];

    if (req.user!.role === 'staff') {
      sql += ` AND (d.assigned_staff_id = ? OR d.territory_id = ?)`;
      params.push(req.user!.id, req.user!.territory_id ?? '');
    }

    if (search) {
      sql += ` AND (lower(d.business_name) LIKE lower(?) OR lower(d.dealer_code) LIKE lower(?) OR lower(d.city) LIKE lower(?) OR d.phone LIKE ?)`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (territoryId) {
      sql += ` AND d.territory_id = ?`;
      params.push(territoryId);
    }
    if (status) {
      sql += ` AND d.status = ?`;
      params.push(status);
    }
    if (dealerType) {
      sql += ` AND d.dealer_type = ?`;
      params.push(dealerType);
    }

    sql += ` ORDER BY d.created_at DESC`;
    const rows = db.prepare(sql).all(...params);
    res.json({ data: rows });
  });

  router.post('/', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const body = dealerSchema.parse(req.body);
      const duplicate = db
        .prepare(`SELECT id, business_name, dealer_code FROM dealers WHERE phone = ? OR (gstin IS NOT NULL AND gstin != '' AND gstin = ?)`)
        .get(body.phone, body.gstin ?? '') as { id: string; business_name: string; dealer_code: string } | undefined;

      if (duplicate && !req.body.allowDuplicate) {
        throw new ApiError(409, 'DUPLICATE_DEALER', `Potential duplicate dealer found: ${duplicate.business_name} (${duplicate.dealer_code})`, duplicate);
      }

      const id = uuidv4();
      const now = new Date().toISOString();
      const isProspect = req.user!.role === 'staff' || body.dealer_type === 'prospect';
      const status = body.status ?? (isProspect ? 'prospect' : 'active');
      const code = body.dealer_code || `DLR-${Date.now().toString().slice(-6)}`;

      db.prepare(
        `INSERT INTO dealers (id, dealer_code, business_name, dealer_type, contact_name, phone, email, gstin, address_line, city, state, pincode, latitude, longitude, territory_id, assigned_staff_id, created_by, status, manual_balance, notes, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        code,
        body.business_name,
        body.dealer_type,
        body.contact_name,
        body.phone,
        body.email || null,
        body.gstin || null,
        body.address_line,
        body.city,
        body.state,
        body.pincode || null,
        body.latitude ?? null,
        body.longitude ?? null,
        body.territory_id ?? req.user!.territory_id ?? null,
        body.assigned_staff_id ?? (req.user!.role === 'staff' ? req.user!.id : null),
        req.user!.id,
        status,
        body.manual_balance,
        body.notes ?? null,
        now,
        now,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'DEALER_CREATED',
        entityType: 'dealers',
        entityId: id,
        newValues: { dealer_code: code, business_name: body.business_name, status },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const created = db.prepare(`SELECT * FROM dealers WHERE id = ?`).get(id);
      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.get('/export', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(
        `SELECT d.dealer_code, d.business_name, d.dealer_type, d.contact_name, d.phone, d.gstin, d.city, d.state, t.name AS territory, u.full_name AS assigned_staff, d.status, d.manual_balance
         FROM dealers d
         LEFT JOIN territories t ON d.territory_id = t.id
         LEFT JOIN users u ON d.assigned_staff_id = u.id
         ORDER BY d.business_name ASC`,
      )
      .all() as Array<Record<string, unknown>>;

    const headers = ['dealer_code', 'business_name', 'dealer_type', 'contact_name', 'phone', 'gstin', 'city', 'state', 'territory', 'assigned_staff', 'status', 'manual_balance'];
    const csv = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(',')),
    ].join('\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="viaz-dealers-export.csv"');
    res.send(csv);
  });

  router.post('/import', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const rows = z.array(dealerSchema).parse(req.body.rows || []);
      const now = new Date().toISOString();
      let successCount = 0;
      const errors: Array<{ row: number; message: string }> = [];

      rows.forEach((row, idx) => {
        try {
          const id = uuidv4();
          const code = row.dealer_code || `DLR-IMP-${Date.now().toString().slice(-5)}-${idx + 1}`;
          db.prepare(
            `INSERT INTO dealers (id, dealer_code, business_name, dealer_type, contact_name, phone, gstin, address_line, city, state, territory_id, assigned_staff_id, created_by, status, manual_balance, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          ).run(
            id,
            code,
            row.business_name,
            row.dealer_type,
            row.contact_name,
            row.phone,
            row.gstin ?? null,
            row.address_line,
            row.city,
            row.state,
            row.territory_id ?? null,
            row.assigned_staff_id ?? null,
            req.user!.id,
            row.status ?? 'active',
            row.manual_balance ?? 0,
            now,
            now,
          );
          successCount++;
        } catch (e) {
          errors.push({ row: idx + 1, message: e instanceof Error ? e.message : 'Insert failed' });
        }
      });

      db.prepare(
        `INSERT INTO import_jobs (id, job_type, filename, total_rows, success_rows, error_rows, errors_json, status, created_by, created_at)
         VALUES (?, 'dealers_csv', ?, ?, ?, ?, ?, 'completed', ?, ?)`,
      ).run(uuidv4(), req.body.filename || 'import.csv', rows.length, successCount, errors.length, JSON.stringify(errors), req.user!.id, now);

      res.json({ total: rows.length, success: successCount, errors });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const dealer = db
        .prepare(
          `SELECT d.*, t.name AS territory_name, u.full_name AS assigned_staff_name
           FROM dealers d
           LEFT JOIN territories t ON d.territory_id = t.id
           LEFT JOIN users u ON d.assigned_staff_id = u.id
           WHERE d.id = ?`,
        )
        .get(String(req.params.id)) as Record<string, unknown> | undefined;

      if (!dealer) throw new ApiError(404, 'NOT_FOUND', 'Dealer not found');
      if (req.user!.role === 'staff' && dealer.assigned_staff_id !== req.user!.id && dealer.territory_id !== req.user!.territory_id) {
        throw new ApiError(403, 'FORBIDDEN', 'You are not authorized to view this dealer');
      }
      res.json({ data: dealer });
    } catch (err) {
      next(err);
    }
  });

  router.get('/:id/timeline', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const visits = db
        .prepare(`SELECT v.*, u.full_name AS staff_name FROM dealer_visits v JOIN users u ON v.staff_id = u.id WHERE v.dealer_id = ? ORDER BY v.check_in_at DESC`)
        .all(id);
      const orders = db
        .prepare(`SELECT o.*, u.full_name AS staff_name FROM sales_orders o JOIN users u ON o.staff_id = u.id WHERE o.dealer_id = ? ORDER BY o.created_at DESC`)
        .all(id);
      const collections = db
        .prepare(`SELECT c.*, u.full_name AS staff_name FROM collections c JOIN users u ON c.staff_id = u.id WHERE c.dealer_id = ? ORDER BY c.created_at DESC`)
        .all(id);
      const followups = db
        .prepare(`SELECT f.*, u.full_name AS staff_name FROM followups f JOIN users u ON f.staff_id = u.id WHERE f.dealer_id = ? ORDER BY f.due_at DESC`)
        .all(id);

      res.json({ data: { visits, orders, collections, followups } });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM dealers WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Dealer not found');

      const body = dealerSchema.partial().parse(req.body);
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE dealers SET
          business_name = COALESCE(?, business_name),
          dealer_type = COALESCE(?, dealer_type),
          contact_name = COALESCE(?, contact_name),
          phone = COALESCE(?, phone),
          email = COALESCE(?, email),
          gstin = COALESCE(?, gstin),
          address_line = COALESCE(?, address_line),
          city = COALESCE(?, city),
          state = COALESCE(?, state),
          pincode = COALESCE(?, pincode),
          territory_id = COALESCE(?, territory_id),
          assigned_staff_id = COALESCE(?, assigned_staff_id),
          status = COALESCE(?, status),
          manual_balance = COALESCE(?, manual_balance),
          notes = COALESCE(?, notes),
          updated_at = ?
         WHERE id = ?`,
      ).run(
        body.business_name ?? null,
        body.dealer_type ?? null,
        body.contact_name ?? null,
        body.phone ?? null,
        body.email ?? null,
        body.gstin ?? null,
        body.address_line ?? null,
        body.city ?? null,
        body.state ?? null,
        body.pincode ?? null,
        body.territory_id ?? null,
        body.assigned_staff_id ?? null,
        body.status ?? null,
        body.manual_balance ?? null,
        body.notes ?? null,
        now,
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'DEALER_UPDATED',
        entityType: 'dealers',
        entityId: id,
        oldValues: existing,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM dealers WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.post('/:id/approve', requireAuth, requireRole('owner', 'admin', 'manager'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const now = new Date().toISOString();
      db.prepare(`UPDATE dealers SET status = 'active', dealer_type = CASE WHEN dealer_type = 'prospect' THEN 'retailer' ELSE dealer_type END, approved_by = ?, approved_at = ?, updated_at = ? WHERE id = ?`).run(
        req.user!.id,
        now,
        now,
        id,
      );
      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'DEALER_PROSPECT_APPROVED',
        entityType: 'dealers',
        entityId: id,
        newValues: { status: 'active' },
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ data: db.prepare(`SELECT * FROM dealers WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
