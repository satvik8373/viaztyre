import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { JsonStore } from '../db/store.js';
import { ApiError } from '../middleware/error.js';
import { createAuthMiddleware, getAccessSecret, getRefreshSecret, type AuthedRequest } from '../middleware/auth.js';
import { writeAuditLog } from '../utils/audit.js';

const loginSchema = z.object({
  identifier: z.string().min(3),
  password: z.string().min(6),
  deviceInfo: z.string().optional(),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const forgotSchema = z.object({
  identifier: z.string().min(3),
});

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

export function createAuthRouter(store: JsonStore): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(store);

  router.post('/login', (req, res, next) => {
    try {
      const { identifier, password, deviceInfo } = loginSchema.parse(req.body);
      const idTrim = identifier.trim().toLowerCase();
      const user = store.data.users.find(
        (u) => u.email.toLowerCase() === idTrim || u.phone === identifier.trim(),
      );

      if (!user || !bcrypt.compareSync(password, user.password_hash)) {
        throw new ApiError(401, 'INVALID_CREDENTIALS', 'Invalid email/phone or password');
      }

      if (!user.is_active) {
        throw new ApiError(403, 'ACCOUNT_DEACTIVATED', 'Account is deactivated. Contact your administrator.');
      }

      const accessToken = jwt.sign({ sub: user.id, role: user.role }, getAccessSecret(), { expiresIn: '2h' });
      const refreshToken = jwt.sign({ sub: user.id, jti: uuidv4() }, getRefreshSecret(), { expiresIn: '7d' });

      const sessionId = uuidv4();
      const expiresAt = new Date(Date.now() + 7 * 86400000).toISOString();
      store.data.sessions.push({
        id: sessionId,
        user_id: user.id,
        refresh_token_hash: hashToken(refreshToken),
        device_info: deviceInfo ?? 'web',
        ip_address: req.ip ?? null,
        expires_at: expiresAt,
        revoked_at: null,
        created_at: new Date().toISOString(),
      });
      store.save();

      writeAuditLog(store, {
        actorId: user.id,
        action: 'AUTH_LOGIN',
        entityType: 'sessions',
        entityId: sessionId,
        ipAddress: req.ip,
        correlationId: (req as AuthedRequest).correlationId,
      });

      res.json({
        accessToken,
        refreshToken,
        user: {
          id: user.id,
          employee_code: user.employee_code,
          full_name: user.full_name,
          email: user.email,
          phone: user.phone,
          role: user.role,
          permissions: JSON.parse(user.permissions_json || '[]'),
          territory_id: user.territory_id,
          manager_id: user.manager_id,
        },
      });
    } catch (err) {
      next(err);
    }
  });

  router.post('/refresh', (req, res, next) => {
    try {
      const { refreshToken } = refreshSchema.parse(req.body);
      let decoded: { sub: string };
      try {
        decoded = jwt.verify(refreshToken, getRefreshSecret()) as { sub: string };
      } catch {
        throw new ApiError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token invalid or expired');
      }

      const tokenHash = hashToken(refreshToken);
      const session = store.data.sessions.find((s) => s.refresh_token_hash === tokenHash);
      if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) {
        throw new ApiError(401, 'SESSION_REVOKED', 'Session expired or revoked');
      }

      const user = store.data.users.find((u) => u.id === decoded.sub);
      if (!user || !user.is_active) {
        throw new ApiError(401, 'ACCOUNT_INACTIVE', 'Account inactive');
      }

      const newAccessToken = jwt.sign({ sub: user.id, role: user.role }, getAccessSecret(), { expiresIn: '2h' });
      const newRefreshToken = jwt.sign({ sub: user.id, jti: uuidv4() }, getRefreshSecret(), { expiresIn: '7d' });

      session.revoked_at = new Date().toISOString();
      store.data.sessions.push({
        id: uuidv4(),
        user_id: user.id,
        refresh_token_hash: hashToken(newRefreshToken),
        ip_address: req.ip ?? null,
        expires_at: new Date(Date.now() + 7 * 86400000).toISOString(),
        revoked_at: null,
        created_at: new Date().toISOString(),
      });
      store.save();

      res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const now = new Date().toISOString();
      const refreshToken = req.body?.refreshToken as string | undefined;
      if (refreshToken) {
        const h = hashToken(refreshToken);
        const s = store.data.sessions.find((x) => x.refresh_token_hash === h);
        if (s) s.revoked_at = now;
      } else {
        for (const s of store.data.sessions) {
          if (s.user_id === req.user!.id && !s.revoked_at) s.revoked_at = now;
        }
      }
      store.save();
      writeAuditLog(store, {
        actorId: req.user!.id,
        action: 'AUTH_LOGOUT',
        entityType: 'users',
        entityId: req.user!.id,
        ipAddress: req.ip,
        correlationId: req.correlationId,
      });
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  });

  router.post('/forgot-password', (req, res, next) => {
    try {
      const { identifier } = forgotSchema.parse(req.body);
      const idTrim = identifier.trim().toLowerCase();
      const user = store.data.users.find((u) => u.email.toLowerCase() === idTrim || u.phone === identifier.trim());
      if (user) {
        store.data.password_reset_tokens.push({
          id: uuidv4(),
          user_id: user.id,
          token_hash: hashToken(uuidv4()),
          expires_at: new Date(Date.now() + 3600000).toISOString(),
          created_at: new Date().toISOString(),
        });
        store.save();
      }
      res.json({
        message: 'If an account matches that email or phone, password reset instructions have been queued.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    const u = store.data.users.find((x) => x.id === req.user!.id)!;
    const mgr = u.manager_id ? store.data.users.find((x) => x.id === u.manager_id) : null;
    const ter = u.territory_id ? store.data.territories.find((x) => x.id === u.territory_id) : null;
    res.json({
      ...u,
      manager_name: mgr?.full_name ?? null,
      territory_name: ter?.name ?? null,
      permissions: JSON.parse(u.permissions_json || '[]'),
    });
  });

  return router;
}
