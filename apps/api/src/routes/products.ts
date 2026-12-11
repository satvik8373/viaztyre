import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const productSchema = z.object({
  product_code: z.string().min(2),
  name: z.string().min(2),
  category: z.enum(['bicycle_tyre', 'butyl_tube', 'lubricant', 'grease', 'repair_kit']),
  tyre_size: z.string().min(1),
  pattern_model: z.string().optional().nullable(),
  valve_type: z.string().optional().nullable(),
  unit: z.enum(['nos', 'pcs', 'box', 'litre', 'kg']),
  base_rate: z.number().min(0),
  gst_rate: z.number().min(0).max(28).default(18),
  is_active: z.boolean().default(true),
});

export function createProductsRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (req, res) => {
    const search = (req.query.search as string) || '';
    const category = (req.query.category as string) || '';
    const activeOnly = req.query.activeOnly === 'true';

    let sql = `SELECT * FROM products WHERE 1=1`;
    const params: string[] = [];

    if (search) {
      sql += ` AND (lower(name) LIKE lower(?) OR lower(product_code) LIKE lower(?) OR lower(tyre_size) LIKE lower(?))`;
      params.push(`%${search}%`, `%${search}%`, `%${search}%`);
    }
    if (category) {
      sql += ` AND category = ?`;
      params.push(category);
    }
    if (activeOnly) {
      sql += ` AND is_active = 1`;
    }
    sql += ` ORDER BY category ASC, name ASC`;
    res.json({ data: db.prepare(sql).all(...params) });
  });

  router.post('/', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const body = productSchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO products (id, product_code, name, category, tyre_size, pattern_model, valve_type, unit, base_rate, gst_rate, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(
        id,
        body.product_code,
        body.name,
        body.category,
        body.tyre_size,
        body.pattern_model ?? null,
        body.valve_type ?? null,
        body.unit,
        body.base_rate,
        body.gst_rate,
        body.is_active ? 1 : 0,
        now,
        now,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'PRODUCT_CREATED',
        entityType: 'products',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Product not found');

      const body = productSchema.partial().parse(req.body);
      const now = new Date().toISOString();
      db.prepare(
        `UPDATE products SET
          product_code = COALESCE(?, product_code),
          name = COALESCE(?, name),
          category = COALESCE(?, category),
          tyre_size = COALESCE(?, tyre_size),
          pattern_model = COALESCE(?, pattern_model),
          valve_type = COALESCE(?, valve_type),
          unit = COALESCE(?, unit),
          base_rate = COALESCE(?, base_rate),
          gst_rate = COALESCE(?, gst_rate),
          is_active = COALESCE(?, is_active),
          updated_at = ?
         WHERE id = ?`,
      ).run(
        body.product_code ?? null,
        body.name ?? null,
        body.category ?? null,
        body.tyre_size ?? null,
        body.pattern_model ?? null,
        body.valve_type ?? null,
        body.unit ?? null,
        body.base_rate ?? null,
        body.gst_rate ?? null,
        body.is_active === undefined ? null : body.is_active ? 1 : 0,
        now,
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'PRODUCT_UPDATED',
        entityType: 'products',
        entityId: id,
        oldValues: existing,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ data: db.prepare(`SELECT * FROM products WHERE id = ?`).get(id) });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
