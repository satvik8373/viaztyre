import { Router } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import crypto from 'node:crypto';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import type { DatabaseSync } from '../db/connection.js';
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

export function createAuthRouter(db: DatabaseSync): Router {
  const router = Router();
  const requireAuth = createAuthMiddleware(db);

  router.post('/login', (req, res, next) => {
    try {
      const { identifier, password, deviceInfo } = loginSchema.parse(req.body);
      const user = db
        .prepare(
          `SELECT id, employee_code, full_name, email, phone, password_hash, role, permissions_json, territory_id, manager_id, is_active
           FROM users WHERE lower(email) = lower(?) OR phone = ?`,
        )
        .get(identifier.trim(), identifier.trim()) as
        | {
            id: string;
            employee_code: string;
            full_name: string;
            email: string;
            phone: string;
            password_hash: string;
            role: string;
            permissions_json: string;
            territory_id: string | null;
            manager_id: string | null;
            is_active: number;
          }
        | undefined;

      // Generic error so we never reveal whether email/phone exists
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
      db.prepare(
        `INSERT INTO sessions (id, user_id, refresh_token_hash, device_info, ip_address, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
      ).run(sessionId, user.id, hashToken(refreshToken), deviceInfo ?? 'web', req.ip ?? null, expiresAt, new Date().toISOString());

      writeAuditLog(db, {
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
      const session = db
        .prepare(`SELECT id, user_id, expires_at, revoked_at FROM sessions WHERE refresh_token_hash = ?`)
        .get(tokenHash) as { id: string; user_id: string; expires_at: string; revoked_at: string | null } | undefined;

      if (!session || session.revoked_at || new Date(session.expires_at) < new Date()) {
        throw new ApiError(401, 'SESSION_REVOKED', 'Session expired or revoked');
      }

      const user = db.prepare(`SELECT id, role, is_active FROM users WHERE id = ?`).get(decoded.sub) as
        | { id: string; role: string; is_active: number }
        | undefined;
      if (!user || !user.is_active) {
        throw new ApiError(401, 'ACCOUNT_INACTIVE', 'Account inactive');
      }

      // Rotate refresh token
      const newAccessToken = jwt.sign({ sub: user.id, role: user.role }, getAccessSecret(), { expiresIn: '2h' });
      const newRefreshToken = jwt.sign({ sub: user.id, jti: uuidv4() }, getRefreshSecret(), { expiresIn: '7d' });

      db.prepare(`UPDATE sessions SET revoked_at = ? WHERE id = ?`).run(new Date().toISOString(), session.id);
      db.prepare(
        `INSERT INTO sessions (id, user_id, refresh_token_hash, ip_address, expires_at, created_at)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(uuidv4(), user.id, hashToken(newRefreshToken), req.ip ?? null, new Date(Date.now() + 7 * 86400000).toISOString(), new Date().toISOString());

      res.json({ accessToken: newAccessToken, refreshToken: newRefreshToken });
    } catch (err) {
      next(err);
    }
  });

  router.post('/logout', requireAuth, (req: AuthedRequest, res, next) => {
    try {
      const refreshToken = req.body?.refreshToken as string | undefined;
      if (refreshToken) {
        db.prepare(`UPDATE sessions SET revoked_at = ? WHERE refresh_token_hash = ?`).run(
          new Date().toISOString(),
          hashToken(refreshToken),
        );
      } else {
        db.prepare(`UPDATE sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL`).run(
          new Date().toISOString(),
          req.user!.id,
        );
      }
      writeAuditLog(db, {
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
      const user = db
        .prepare(`SELECT id FROM users WHERE lower(email) = lower(?) OR phone = ?`)
        .get(identifier.trim(), identifier.trim()) as { id: string } | undefined;

      if (user) {
        const rawToken = uuidv4();
        db.prepare(
          `INSERT INTO password_reset_tokens (id, user_id, token_hash, expires_at, created_at)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(uuidv4(), user.id, hashToken(rawToken), new Date(Date.now() + 3600000).toISOString(), new Date().toISOString());
      }
      // Always return generic success message
      res.json({
        message: 'If an account matches that email or phone, password reset instructions have been queued.',
      });
    } catch (err) {
      next(err);
    }
  });

  router.get('/me', requireAuth, (req: AuthedRequest, res) => {
    const profile = db
      .prepare(
        `SELECT u.id, u.employee_code, u.full_name, u.email, u.phone, u.role, u.permissions_json,
                u.manager_id, m.full_name AS manager_name, u.territory_id, t.name AS territory_name,
                u.work_window_start, u.work_window_end, u.is_active, u.privacy_notice_accepted_at
         FROM users u
         LEFT JOIN users m ON u.manager_id = m.id
         LEFT JOIN territories t ON u.territory_id = t.id
         WHERE u.id = ?`,
      )
      .get(req.user!.id) as Record<string, unknown>;
    res.json({
      ...profile,
      permissions: JSON.parse((profile.permissions_json as string) || '[]'),
    });
  });

  return router;
}
