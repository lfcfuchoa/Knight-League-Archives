export type NodeEnvironment = 'development' | 'test' | 'production';

export interface SecurityConfig {
  readonly nodeEnv: NodeEnvironment;
  readonly allowedOrigins: readonly string[];
  readonly trustProxy: boolean | number | string;
  readonly enableHsts: boolean;
  readonly forceHttpsRedirect: boolean;
  readonly jsonBodyLimit: string;
  readonly maxBodyBytes: number;
  readonly rateLimitWindowMs: number;
  readonly rateLimitMaxRequests: number;
  readonly rateLimitWriteMaxRequests: number;
  readonly authIssuer: string | null;
  readonly authAudience: string | null;
  readonly authClockSkewSeconds: number;
  /**
   * Mapeamento configuravel de funcoes para permissoes no servidor.
   * Permanece vazio por padrao ate ratificacao oficial das funcoes da Knight League.
   * Ausencia de funcao nunca concede permissao.
   */
  readonly roleBindings: Readonly<Record<string, readonly string[]>>;
}

function parseNodeEnv(raw: string | undefined): NodeEnvironment {
  if (raw === 'production' || raw === 'test' || raw === 'development') {
    return raw;
  }
  return 'development';
}

function parseBoolean(raw: string | undefined, fallback = false): boolean {
  if (!raw) return fallback;
  const v = raw.trim().toLowerCase();
  if (v === 'true' || v === '1' || v === 'yes') return true;
  if (v === 'false' || v === '0' || v === 'no') return false;
  return fallback;
}

function parsePositiveInt(raw: string | undefined, fallback: number, min = 1, max = 1_000_000): number {
  if (!raw) return fallback;
  const n = Number.parseInt(raw, 10);
  if (!Number.isFinite(n) || n < min || n > max) return fallback;
  return n;
}

function parseBodyLimitBytes(limit: string): number {
  const m = /^(\d+)(b|kb|mb)?$/i.exec(limit.trim());
  if (!m) return 256 * 1024;
  const num = Number.parseInt(m[1], 10);
  const unit = (m[2] ?? 'b').toLowerCase();
  if (unit === 'mb') return num * 1024 * 1024;
  if (unit === 'kb') return num * 1024;
  return num;
}

export function parseAllowedOrigins(raw: string | undefined): readonly string[] {
  if (!raw || !raw.trim()) return Object.freeze([]);
  const normalized: string[] = [];
  for (const entry of raw.split(',')) {
    const trimmed = entry.trim();
    if (!trimmed) continue;
    if (trimmed === '*') {
      throw new Error(
        'Configuracao CORS invalida: wildcard "*" nao e permitido em ALLOWED_ORIGINS.'
      );
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error(`Protocolo CORS invalido: ${parsed.protocol}`);
      }
      if (!normalized.includes(parsed.origin)) {
        normalized.push(parsed.origin);
      }
    } catch {
      throw new Error(`Origem CORS invalida em ALLOWED_ORIGINS: "${trimmed}".`);
    }
  }
  return Object.freeze(normalized);
}

function parseTrustProxy(raw: string | undefined): boolean | number | string {
  if (!raw || !raw.trim()) return false;
  const v = raw.trim().toLowerCase();
  if (v === 'false' || v === '0') return false;
  if (v === 'true') return 1;
  if (/^\d+$/.test(v)) return Number.parseInt(v, 10);
  return raw.trim();
}

export function loadSecurityConfig(
  overrides: Partial<SecurityConfig> = {},
  env: NodeJS.ProcessEnv = process.env
): SecurityConfig {
  const nodeEnv = overrides.nodeEnv ?? parseNodeEnv(env.NODE_ENV);
  const jsonBodyLimit = overrides.jsonBodyLimit ?? (env.JSON_BODY_LIMIT?.trim() || '256kb');
  const allowedOrigins =
    overrides.allowedOrigins !== undefined
      ? parseAllowedOrigins(overrides.allowedOrigins.join(','))
      : parseAllowedOrigins(env.ALLOWED_ORIGINS);

  return Object.freeze({
    nodeEnv,
    allowedOrigins,
    trustProxy: overrides.trustProxy ?? parseTrustProxy(env.TRUST_PROXY),
    enableHsts: overrides.enableHsts ?? parseBoolean(env.ENABLE_HSTS, false),
    forceHttpsRedirect:
      overrides.forceHttpsRedirect ?? parseBoolean(env.FORCE_HTTPS_REDIRECT, false),
    jsonBodyLimit,
    maxBodyBytes: overrides.maxBodyBytes ?? parseBodyLimitBytes(jsonBodyLimit),
    rateLimitWindowMs:
      overrides.rateLimitWindowMs ??
      parsePositiveInt(env.RATE_LIMIT_WINDOW_MS, 60_000, 1_000, 3_600_000),
    rateLimitMaxRequests:
      overrides.rateLimitMaxRequests ??
      parsePositiveInt(env.RATE_LIMIT_MAX_REQUESTS, 120, 1, 100_000),
    rateLimitWriteMaxRequests:
      overrides.rateLimitWriteMaxRequests ??
      parsePositiveInt(env.RATE_LIMIT_WRITE_MAX_REQUESTS, 30, 1, 50_000),
    authIssuer: overrides.authIssuer ?? (env.AUTH_ISSUER?.trim() || null),
    authAudience: overrides.authAudience ?? (env.AUTH_AUDIENCE?.trim() || null),
    authClockSkewSeconds:
      overrides.authClockSkewSeconds ??
      parsePositiveInt(env.AUTH_CLOCK_SKEW_SECONDS, 30, 0, 300),
    roleBindings: Object.freeze({ ...(overrides.roleBindings ?? {}) }),
  });
}
