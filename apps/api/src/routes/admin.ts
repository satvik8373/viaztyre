import { Router } from 'express';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { createAuthMiddleware, requireRole, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

export function createAdminRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.get('/settings', requireAuth, (_req, res) => {
    res.json({ data: store.data.settings });
  });

  router.patch('/settings', requireAuth, requireRole('owner', 'admin'), (req: AuthedRequest, res, next) => {
    try {
      const payload = z.record(z.unknown()).parse(req.body);
      Object.assign(store.data.settings, payload);
      store.save();
      writeAuditLog(store, {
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
    const action = ((req.query.action as string) || '').toLowerCase();

    let rows = store.data.audit_logs.slice();
    if (entityType) rows = rows.filter((a) => a.entity_type === entityType);
    if (action) rows = rows.filter((a) => a.action.toLowerCase().includes(action));
    rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
    res.json({
      data: rows.slice(0, 200).map((a) => {
        const actor = store.data.users.find((u) => u.id === a.actor_id);
        return { ...a, actor_name: actor?.full_name ?? null, actor_code: actor?.employee_code ?? null };
      }),
    });
  });

  router.get('/notifications', requireAuth, (req: AuthedRequest, res) => {
    const rows = store.data.notifications
      .filter((n) => n.user_id === req.user!.id)
      .sort((a, b) => b.created_at.localeCompare(a.created_at))
      .slice(0, 50);
    res.json({ data: rows });
  });

  router.post('/notifications/:id/read', requireAuth, (req: AuthedRequest, res) => {
    const id = String(req.params.id);
    const n = store.data.notifications.find((x) => x.id === id && x.user_id === req.user!.id);
    if (n) {
      n.is_read = 1;
      store.save();
    }
    res.json({ success: true });
  });

  return router;
}
