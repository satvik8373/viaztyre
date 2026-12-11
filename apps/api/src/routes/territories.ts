import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const territorySchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  city: z.string().min(2),
  state: z.string().default('Gujarat'),
  is_active: z.boolean().default(true),
});

export function createTerritoriesRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/', requireAuth, (_req, res) => {
    const rows = store.data.territories
      .map((t) => {
        const staff_count = store.data.users.filter((u) => u.territory_id === t.id && u.is_active === 1).length;
        const dealerIds = new Set(store.data.dealers.filter((d) => d.territory_id === t.id).map((d) => d.id));
        const dealer_count = store.data.dealers.filter((d) => d.territory_id === t.id && d.status === 'active').length;
        const approved_sales = store.data.sales_orders
          .filter((o) => dealerIds.has(o.dealer_id) && o.status === 'approved')
          .reduce((sum, o) => sum + Number(o.grand_total || 0), 0);
        return { ...t, staff_count, dealer_count, approved_sales };
      })
      .sort((a, b) => a.name.localeCompare(b.name));
    res.json({ data: rows });
  });

  router.post('/', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const body = territorySchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      const created = { id, ...body, is_active: body.is_active ? 1 : 0, created_at: now, updated_at: now };
      store.data.territories.push(created);
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'TERRITORY_CREATED',
        entityType: 'territories',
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
      const existing = store.data.territories.find((t) => t.id === id);
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Territory not found');

      const body = territorySchema.partial().parse(req.body);
      if (body.is_active === false) {
        const activeAssignments = store.data.users.filter((u) => u.territory_id === id && u.is_active === 1).length;
        if (activeAssignments > 0) {
          throw new ApiError(409, 'ACTIVE_ASSIGNMENTS_EXIST', 'Reassign active staff before deactivating this territory');
        }
      }

      Object.assign(existing, {
        ...body,
        is_active: body.is_active === undefined ? existing.is_active : body.is_active ? 1 : 0,
        updated_at: new Date().toISOString(),
      });
      store.save();

      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'TERRITORY_UPDATED',
        entityType: 'territories',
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
