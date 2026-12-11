import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createTerritoriesRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/', requireAuth, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT t.*,
          (SELECT COUNT(*) FROM users u WHERE u.territory_id = t.id AND u.is_active = 1) AS staff_count,
          (SELECT COUNT(*) FROM dealers d WHERE d.territory_id = t.id AND d.status = 'active') AS dealer_count,
          (SELECT COALESCE(SUM(o.grand_total), 0) FROM sales_orders o JOIN dealers d ON o.dealer_id = d.id WHERE d.territory_id = t.id AND o.status = 'approved') AS approved_sales
         FROM territories t
         ORDER BY t.name ASC`,
      )
      .all();
    res.json({ data: rows });
  });

  router.post('/', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const body = territorySchema.parse(req.body);
      const id = uuidv4();
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO territories (id, code, name, city, state, is_active, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ).run(id, body.code, body.name, body.city, body.state, body.is_active ? 1 : 0, now, now);

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'TERRITORY_CREATED',
        entityType: 'territories',
        entityId: id,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const created = db.prepare(`SELECT * FROM territories WHERE id = ?`).get(id);
      res.status(201).json({ data: created });
    } catch (err) {
      next(err);
    }
  });

  router.patch('/:id', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const id = String(req.params.id);
      const existing = db.prepare(`SELECT * FROM territories WHERE id = ?`).get(id) as Record<string, unknown> | undefined;
      if (!existing) throw new ApiError(404, 'NOT_FOUND', 'Territory not found');

      const body = territorySchema.partial().parse(req.body);
      if (body.is_active === false) {
        const activeAssignments = db
          .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE territory_id = ? AND is_active = 1`)
          .get(id) as { cnt: number };
        if (activeAssignments.cnt > 0) {
          throw new ApiError(409, 'ACTIVE_ASSIGNMENTS_EXIST', 'Reassign active staff before deactivating this territory');
        }
      }

      const now = new Date().toISOString();
      db.prepare(
        `UPDATE territories SET
          code = COALESCE(?, code),
          name = COALESCE(?, name),
          city = COALESCE(?, city),
          state = COALESCE(?, state),
          is_active = COALESCE(?, is_active),
          updated_at = ?
         WHERE id = ?`,
      ).run(
        body.code ?? null,
        body.name ?? null,
        body.city ?? null,
        body.state ?? null,
        body.is_active === undefined ? null : body.is_active ? 1 : 0,
        now,
        id,
      );

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'TERRITORY_UPDATED',
        entityType: 'territories',
        entityId: id,
        oldValues: existing,
        newValues: body,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      const updated = db.prepare(`SELECT * FROM territories WHERE id = ?`).get(id);
      res.json({ data: updated });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
