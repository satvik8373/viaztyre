export type UserRole = 'owner' | 'admin' | 'manager' | 'staff' | 'accounts';

export interface AuthUser {
  id: string;
  employee_code: string;
  full_name: string;
  email: string;
  phone: string;
  role: UserRole;
  permissions: string[];
  territory_id: string | null;
  manager_id: string | null;
}

export interface ApiErrorEnvelope {
  error: {
    code: string;
    message: string;
    details?: unknown;
    correlationId?: string;
  };
}

export class ApiClientError extends Error {
  status: number;
  code: string;
  details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const TOKEN_KEY = 'viaz_access_token';
const REFRESH_KEY = 'viaz_refresh_token';
const USER_KEY = 'viaz_auth_user';

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setAuthSession(accessToken: string, refreshToken: string, user: AuthUser): void {
  localStorage.setItem(TOKEN_KEY, accessToken);
  localStorage.setItem(REFRESH_KEY, refreshToken);
  localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearAuthSession(): void {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(REFRESH_KEY);
  localStorage.removeItem(USER_KEY);
}

export function getStoredUser(): AuthUser | null {
  const raw = localStorage.getItem(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as AuthUser;
  } catch {
    return null;
  }
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> | undefined),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`/api/v1${path}`, {
    ...options,
    headers,
  });

  if (res.status === 401 && path !== '/auth/login') {
    const refreshToken = localStorage.getItem(REFRESH_KEY);
    if (refreshToken) {
      const refreshRes = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken }),
      });
      if (refreshRes.ok) {
        const refreshed = (await refreshRes.json()) as { accessToken: string; refreshToken: string };
        localStorage.setItem(TOKEN_KEY, refreshed.accessToken);
        localStorage.setItem(REFRESH_KEY, refreshed.refreshToken);
        headers.Authorization = `Bearer ${refreshed.accessToken}`;
        const retryRes = await fetch(`/api/v1${path}`, { ...options, headers });
        if (retryRes.ok) {
          return (await retryRes.json()) as T;
        }
      }
    }
    clearAuthSession();
    window.location.href = '/login';
    throw new ApiClientError(401, 'UNAUTHORIZED', 'Session expired');
  }

  const text = await res.text();
  const parsed = text ? JSON.parse(text) : null;

  if (!res.ok) {
    const errEnv = parsed as ApiErrorEnvelope | null;
    throw new ApiClientError(
      res.status,
      errEnv?.error?.code || 'REQUEST_FAILED',
      errEnv?.error?.message || `HTTP ${res.status}`,
      errEnv?.error?.details,
    );
  }

  return parsed as T;
}
