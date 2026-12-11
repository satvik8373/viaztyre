import { Router } from 'express';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

export function createAdminRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.get('/settings', requireAuth, (_req, res) => {
    const rows = db.prepare(`SELECT key, value_json, updated_at FROM settings`).all() as Array<{
      key: string;
      value_json: string;
      updated_at: string;
    }>;
    const result: Record<string, unknown> = {};
    for (const r of rows) {
      try {
        result[r.key] = JSON.parse(r.value_json);
      } catch {
        result[r.key] = r.value_json;
      }
    }
    res.json({ data: result });
  });

  router.patch('/settings', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const payload = z.record(z.unknown()).parse(req.body);
      const now = new Date().toISOString();
      const upsert = db.prepare(
        `INSERT INTO settings (key, value_json, updated_by, updated_at) VALUES (?, ?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json, updated_by = excluded.updated_by, updated_at = excluded.updated_at`,
      );

      for (const [k, v] of Object.entries(payload)) {
        upsert.run(k, JSON.stringify(v), req.user!.id, now);
      }

      writeAuditLog(db, {
        actorId: req.user!.id,
        action: 'SETTINGS_UPDATED',
        entityType: 'settings',
        entityId: 'global',
        newValues: payload,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });

      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.get('/audit-logs', requireAuth, requireRole('owner', 'admin'), (req, res) => {
    const entityType = (req.query.entityType as string) || '';
    const action = (req.query.action as string) || '';

    let sql = `
      SELECT al.*, u.full_name AS actor_name, u.employee_code AS actor_code
      FROM audit_logs al
      LEFT JOIN users u ON al.actor_id = u.id
      WHERE 1=1
    `;
    const params: string[] = [];
    if (entityType) {
      sql += ` AND al.entity_type = ?`;
      params.push(entityType);
    }
    if (action) {
      sql += ` AND lower(al.action) LIKE lower(?)`;
      params.push(`%${action}%`);
    }
    sql += ` ORDER BY al.created_at DESC LIMIT 200`;
    res.json({ data: db.prepare(sql).all(...params) });
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = db
      .prepare(`SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 50`)
      .all(req.user!.id);
    res.json({ data: rows });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    db.prepare(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`).run(String(req.params.id), req.user!.id);
    res.json({ success: true });
  });

  return router;
}
