import { v4 as uuidv4 } from 'uuid';
import type { DatabaseSync } from '../db/connection.js';

export interface AuditInput {
  actorId: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  ipAddress?: string | null;
  userAgent?: string | null;
  correlationId?: string | null;
}

export function writeAuditLog(db: DatabaseSync, input: AuditInput): void {
  db.prepare(
    `INSERT INTO audit_logs (id, actor_id, action, entity_type, entity_id, old_values_json, new_values_json, ip_address, user_agent, correlation_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    uuidv4(),
    input.actorId,
    input.action,
    input.entityType,
    input.entityId ?? null,
    input.oldValues !== undefined ? JSON.stringify(input.oldValues) : null,
    input.newValues !== undefined ? JSON.stringify(input.newValues) : null,
    input.ipAddress ?? null,
    input.userAgent ?? null,
    input.correlationId ?? null,
    new Date().toISOString(),
  );
}

export function createNotification(
  db: DatabaseSync,
  userId: string,
  eventType: string,
  title: string,
  body: string,
  entityType?: string,
  entityId?: string,
): void {
  db.prepare(
    `INSERT INTO notifications (id, user_id, event_type, title, body, entity_type, entity_id, is_read, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
  ).run(uuidv4(), userId, eventType, title, body, entityType ?? null, entityId ?? null, new Date().toISOString());
}

export function getSetting<T = string>(db: DatabaseSync, key: string, fallback: T): T {
  const row = db.prepare(`SELECT value_json FROM settings WHERE key = ?`).get(key) as { value_json: string } | undefined;
  if (!row) return fallback;
  try {
    return JSON.parse(row.value_json) as T;
  } catch {
    return fallback;
  }
}
