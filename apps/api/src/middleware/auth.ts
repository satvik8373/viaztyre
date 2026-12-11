import type { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import type { DatabaseSync } from '../db/connection.js';
import { ApiError } from './error.js';

export type UserRole = 'owner' | 'admin' | 'manager' | 'staff' | 'accounts';

export interface AuthUser {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  role: UserRole;
  permissions: string[];
  territory_id: string | null;
  manager_id: string | null;
}

export interface AuthedRequest extends Request {
  user?: AuthUser;
  correlationId?: string;
}

export function getAccessSecret(): string {
  return process.env.JWT_ACCESS_SECRET || 'dev_viaz_access_secret_change_in_prod_2026';
}

export function getRefreshSecret(): string {
  return process.env.JWT_REFRESH_SECRET || 'dev_viaz_refresh_secret_change_in_prod_2026';
}

export function createAuthMiddleware(db: DatabaseSync) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (!header || !header.startsWith('Bearer ')) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    const token = header.slice(7);
    try {
      const decoded = jwt.verify(token, getAccessSecret()) as { sub: string };
      const user = db
        .prepare(
          `SELECT id, employee_code, full_name, email, role, permissions_json, territory_id, manager_id, is_active
           FROM users WHERE id = ?`,
        )
        .get(decoded.sub) as
        | {
            id: string;
            employee_code: string;
            full_name: string;
            email: string;
            role: UserRole;
            permissions_json: string;
            territory_id: string | null;
            manager_id: string | null;
            is_active: number;
          }
        | undefined;

      if (!user || !user.is_active) {
        return next(new ApiError(401, 'ACCOUNT_INACTIVE', 'Session invalid or account deactivated'));
      }

      req.user = {
        id: user.id,
        employee_code: user.employee_code,
        full_name: user.full_name,
        email: user.email,
        role: user.role,
        permissions: JSON.parse(user.permissions_json || '[]') as string[],
        territory_id: user.territory_id,
        manager_id: user.manager_id,
      };
      next();
    } catch {
      next(new ApiError(401, 'TOKEN_EXPIRED', 'Invalid or expired access token'));
    }
  };
}

export function requireRole(...roles: UserRole[]) {
  return (req: AuthedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      return next(new ApiError(401, 'UNAUTHORIZED', 'Authentication required'));
    }
    if (req.user.role === 'owner' || roles.includes(req.user.role)) {
      return next();
    }
    return next(new ApiError(403, 'FORBIDDEN', 'You do not have permission to perform this action'));
  };
}

/**
 * Enforces staff isolation: if the caller is 'staff', they may only access records
 * belonging to their own user ID.
 */
export function resolveScopedStaffId(user: AuthUser, requestedStaffId?: string): string | undefined {
  if (user.role === 'staff') {
    if (requestedStaffId && requestedStaffId !== user.id) {
      throw new ApiError(403, 'FORBIDDEN_STAFF_SCOPE', 'Staff cannot access another staff member records');
    }
    return user.id;
  }
  return requestedStaffId;
}
