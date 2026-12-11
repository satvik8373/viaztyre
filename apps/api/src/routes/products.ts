import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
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

export function createProductsRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (req, res) => {
    const search = ((req.query.search as string) || '').toLowerCase();
    const category = (req.query.category as string) || '';
    const activeOnly = req.query.activeOnly === 'true';

    let rows = store.data.products.slice();
    if (search) {
      rows = rows.filter(
        (p) =>
          p.name.toLowerCase().includes(search) ||
          p.product_code.toLowerCase().includes(search) ||
          p.tyre_size.toLowerCase().includes(search),
      );
    }
    if (category) rows = rows.filter((p) => p.category === category);
    if (activeOnly) rows = rows.filter((p) => p.is_active === 1);
    rows.sort((a, b) => a.category.localeCompare(b.category) || a.name.localeCompare(b.name));
    res.json({ data: rows });
  });

  router.post('/', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const body = productSchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      const created = { id, ...body, is_active: body.is_active ? 1 : 0, created_at: now, updated_at: now };
      store.data.products.push(created);
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'PRODUCT_CREATED',
        entityType: 'products',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = store.data.products.find((p) => p.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Product not found');
      const body = productSchema.partial().parse(req.body);
      Object.assign(existing, {
        ...body,
        is_active: body.is_active === undefined ? existing.is_active : body.is_active ? 1 : 0,
        updated_at: new Date().toISOString(),
      });
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'PRODUCT_UPDATED',
        entityType: 'products',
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

  return router;
}
