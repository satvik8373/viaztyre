import { v4 as uuidv4 } from 'uuid';
import type { JsonStore } from '../db/store.js';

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

export function writeAuditLog(store: JsonStore, input: AuditInput): void {
  store.data.audit_logs.push({
    id: uuidv4(),
    actor_id: input.actorId,
    action: input.action,
    entity_type: input.entityType,
    entity_id: input.entityId ?? null,
    old_values_json: input.oldValues !== undefined ? JSON.stringify(input.oldValues) : null,
    new_values_json: input.newValues !== undefined ? JSON.stringify(input.newValues) : null,
    ip_address: input.ipAddress ?? null,
    user_agent: input.userAgent ?? null,
    correlation_id: input.correlationId ?? null,
    created_at: new Date().toISOString(),
  });
  store.save();
}

export function createNotification(
  store: JsonStore,
  userId: string,
  eventType: string,
  title: string,
  body: string,
  entityType?: string,
  entityId?: string,
): void {
  store.data.notifications.push({
    id: uuidv4(),
    user_id: userId,
    event_type: eventType,
    title,
    body,
    entity_type: entityType ?? null,
    entity_id: entityId ?? null,
    is_read: 0,
    created_at: new Date().toISOString(),
  });
  store.save();
}

export function getSetting<T = string>(store: JsonStore, key: string, fallback: T): T {
  const val = store.data.settings[key];
  return val !== undefined ? (val as T) : fallback;
}
