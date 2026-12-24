import type { NextFunction, Request, Response } from 'express';
import type { SecurityConfig } from './config.ts';
import type { AuditDenialFn } from './auth.ts';

const ALLOWED_API_METHODS = new Set(['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS', 'HEAD']);
const SAFE_HOST_PATTERN = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/;

export function createSecurityHeadersMiddleware(config: SecurityConfig, isApiRoute: boolean) {
  return (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-DNS-Prefetch-Control', 'off');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', isApiRoute ? 'same-origin' : 'cross-origin');
    res.setHeader(
      'Permissions-Policy',
      'camera=(), microphone=(), geolocation=(), payment=(), usb=()'
    );

    if (isApiRoute) {
      res.setHeader(
        'Content-Security-Policy',
        "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
      );
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('Pragma', 'no-cache');
    }

    // HSTS somente quando explicitamente habilitado E a requisicao estiver em HTTPS real
    if (config.enableHsts && req.secure) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    next();
  };
}

export function createHttpsRedirectMiddleware(config: SecurityConfig) {
  return (req: Request, res: Response, next: NextFunction) => {
    if (config.nodeEnv !== 'production' || !config.forceHttpsRedirect || req.secure) {
      return next();
    }
    const host = req.header('host');
    if (!host || !SAFE_HOST_PATTERN.test(host)) {
      res.status(400).json({
        error: {
          code: 'INVALID_HOST',
          message: 'Cabecalho Host invalido.',
        },
      });
      return;
    }
    const pathPart = req.originalUrl.startsWith('/') ? req.originalUrl : '/';
    res.redirect(308, `https://${host}${pathPart}`);
  };
}

export function createCorsMiddleware(config: SecurityConfig, onDenial?: AuditDenialFn) {
  const allowSet = new Set(config.allowedOrigins);

  return (req: Request, res: Response, next: NextFunction) => {
    const originHeader = req.header('origin');
    if (!originHeader) {
      return next();
    }

    let normalizedOrigin: string | null = null;
    try {
      normalizedOrigin = new URL(originHeader).origin;
    } catch {
      normalizedOrigin = null;
    }

    if (!normalizedOrigin || !allowSet.has(normalizedOrigin)) {
      res.setHeader('Vary', 'Origin');
      onDenial?.(req, 'CORS_ORIGIN_DENIED', 403, 'ORIGIN_NOT_ALLOWED');
      res.status(403).json({
        error: {
          code: 'CORS_ORIGIN_DENIED',
          message: 'Origem nao autorizada pela politica CORS do Knight League Core.',
        },
      });
      return;
    }

    res.setHeader('Access-Control-Allow-Origin', normalizedOrigin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, X-Requested-With'
    );
    res.setHeader('Access-Control-Max-Age', '600');

    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export function createMethodGuardMiddleware() {
  return (req: Request, res: Response, next: NextFunction) => {
    if (!ALLOWED_API_METHODS.has(req.method.toUpperCase())) {
      res.setHeader('Allow', 'GET, POST, PATCH, DELETE, OPTIONS, HEAD');
      res.status(405).json({
        error: {
          code: 'METHOD_NOT_ALLOWED',
          message: 'Metodo HTTP nao permitido neste endpoint.',
        },
      });
      return;
    }
    next();
  };
}

interface RateBucket {
  count: number;
  resetAt: number;
}

export function createRateLimitMiddleware(options: {
  windowMs: number;
  maxRequests: number;
  maxWriteRequests: number;
  onDenial?: AuditDenialFn;
}) {
  const readBuckets = new Map<string, RateBucket>();
  const writeBuckets = new Map<string, RateBucket>();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, bucket] of readBuckets.entries()) {
      if (now >= bucket.resetAt) readBuckets.delete(key);
    }
    for (const [key, bucket] of writeBuckets.entries()) {
      if (now >= bucket.resetAt) writeBuckets.delete(key);
    }
  }, Math.max(options.windowMs, 30_000));
  if (typeof cleanup.unref === 'function') {
    cleanup.unref();
  }

  function consume(buckets: Map<string, RateBucket>, key: string, limit: number) {
    const now = Date.now();
    let bucket = buckets.get(key);
    if (!bucket || now >= bucket.resetAt) {
      bucket = { count: 0, resetAt: now + options.windowMs };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    const remaining = Math.max(0, limit - bucket.count);
    return { allowed: bucket.count <= limit, remaining, resetAt: bucket.resetAt };
  }

  return (req: Request, res: Response, next: NextFunction) => {
    const key = req.auth?.subject
      ? `sub:${req.auth.subject}`
      : `ip:${req.ip || req.socket.remoteAddress || 'unknown'}`;

    const isWrite = req.method !== 'GET' && req.method !== 'HEAD' && req.method !== 'OPTIONS';
    const limit = isWrite ? options.maxWriteRequests : options.maxRequests;
    const buckets = isWrite ? writeBuckets : readBuckets;

    const result = consume(buckets, key, limit);
    const resetSeconds = Math.max(1, Math.ceil((result.resetAt - Date.now()) / 1000));
    res.setHeader('RateLimit-Limit', String(limit));
    res.setHeader('RateLimit-Remaining', String(result.remaining));
    res.setHeader('RateLimit-Reset', String(resetSeconds));

    if (!result.allowed) {
      res.setHeader('Retry-After', String(resetSeconds));
      options.onDenial?.(req, 'RATE_LIMIT_EXCEEDED', 429, isWrite ? 'WRITE_LIMIT' : 'READ_LIMIT');
      res.status(429).json({
        error: {
          code: 'RATE_LIMIT_EXCEEDED',
          message: 'Limite de requisicoes excedido. Tente novamente mais tarde.',
        },
      });
      return;
    }

    next();
  };
}
