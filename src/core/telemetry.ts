/**
 * Registro tecnico sanitizado de eventos de integracao.
 * Garante que tokens, senhas, cookies, credenciais e dados pessoais nunca sejam emitidos.
 */

export type IntegrationEventType =
  | 'REQUEST_BLOCKED'
  | 'REQUEST_START'
  | 'REQUEST_SUCCESS'
  | 'REQUEST_ERROR'
  | 'CONTRACT_ERROR'
  | 'AUTH_ERROR'
  | 'ISOLATION_BLOCKED';

export interface IntegrationEvent {
  readonly type: IntegrationEventType;
  readonly clientMode: 'DISABLED' | 'MOCK_TEST' | 'REAL_LOCKED';
  readonly method: string;
  readonly path: string;
  readonly status?: number;
  readonly code?: string;
  readonly timestamp: string;
}

export type IntegrationEventSink = (event: IntegrationEvent) => void;

const REDACT_PATTERN =
  /(token|secret|password|authorization|cookie|credential|api[_-]?key|document_code|bearer)/i;

export function sanitizeTechnicalMetadata(value: unknown, depth = 0): unknown {
  if (depth > 4 || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^bearer\s+/i.test(value.trim())) return '[REDACTED]';
    return value.slice(0, 120);
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) return value.slice(0, 10).map((v) => sanitizeTechnicalMetadata(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = REDACT_PATTERN.test(k) ? '[REDACTED]' : sanitizeTechnicalMetadata(v, depth + 1);
    }
    return out;
  }
  return '[UNSERIALIZABLE]';
}

export function sanitizePathForLog(path: string): string {
  return path.split('?')[0].slice(0, 160);
}

export function createBufferedEventLogger(maxEntries = 100): {
  sink: IntegrationEventSink;
  getEvents(): readonly IntegrationEvent[];
  clear(): void;
} {
  const events: IntegrationEvent[] = [];
  return {
    sink: (event) => {
      if (events.length >= maxEntries) {
        events.shift();
      }
      events.push(
        Object.freeze({
          type: event.type,
          clientMode: event.clientMode,
          method: event.method,
          path: sanitizePathForLog(event.path),
          ...(event.status !== undefined ? { status: event.status } : {}),
          ...(event.code !== undefined ? { code: String(event.code).slice(0, 80) } : {}),
          timestamp: event.timestamp,
        }),
      );
    },
    getEvents: () => Object.freeze([...events]),
    clear: () => {
      events.length = 0;
    },
  };
}
