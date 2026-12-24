import type { KnightDb } from '../db/connection.ts';
import { sanitizeForAudit } from '../security/sanitize.ts';
import { createId, nowIso } from './id.ts';

export interface AuditInput {
  entityType: string;
  entityId: string;
  action: string;
  before?: unknown;
  after?: unknown;
  actor?: string;
  source?: string;
  reason?: string | null;
}

export function recordAuditLog(db: KnightDb, input: AuditInput): string {
  const id = createId('aud');
  db.prepare(
    `INSERT INTO entity_audit_log (
      id, entity_type, entity_id, action, before_json, after_json, actor, source, reason, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    id,
    input.entityType,
    input.entityId,
    input.action,
    input.before !== undefined ? JSON.stringify(sanitizeForAudit(input.before)) : null,
    input.after !== undefined ? JSON.stringify(sanitizeForAudit(input.after)) : null,
    input.actor ?? 'unauthenticated',
    input.source ?? 'OFFICIAL_API',
    input.reason ?? null,
    nowIso()
  );
  return id;
}

export function parseJsonSafe<T = unknown>(value: string | null | undefined): T | null {
  if (!value) return null;
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}
