const SENSITIVE_KEY_PATTERN =
  /(token|secret|password|passwd|authorization|cookie|credential|api[_-]?key|private[_-]?key|document_code|bearer)/i;

const MAX_DEPTH = 6;

/**
 * Redacts sensitive fields recursively before persisting audit metadata or
 * emitting structured server logs.
 */
export function sanitizeForAudit(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return '[TRUNCATED]';
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') {
    if (/^bearer\s+/i.test(value.trim())) return '[REDACTED]';
    return value.length > 300 ? `${value.slice(0, 300)}...` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (Array.isArray(value)) {
    return value.slice(0, 25).map((item) => sanitizeForAudit(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(k)) {
        out[k] = '[REDACTED]';
      } else {
        out[k] = sanitizeForAudit(v, depth + 1);
      }
    }
    return out;
  }
  return '[UNSERIALIZABLE]';
}

export function sanitizeHeaderValue(value: string | undefined, maxLen = 120): string {
  if (!value) return '';
  return value.replace(/[\r\n\t]+/g, ' ').trim().slice(0, maxLen);
}
