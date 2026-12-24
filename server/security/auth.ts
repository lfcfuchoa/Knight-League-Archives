import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import {
  AuthVerificationError,
  type AuthenticatedPrincipal,
  type AuthProvider,
  type PrincipalSystem,
} from './types.ts';

const VALID_SYSTEMS = new Set<PrincipalSystem>([
  'OFFICIAL_PORTAL',
  'OFFICIAL_ADMIN',
  'KNIGHT_LEAGUE_GAME',
  'UNKNOWN',
]);

function extractBearerToken(req: Request): string | null {
  const header = req.header('authorization');
  if (!header) return null;
  const parts = header.trim().split(/\s+/);
  if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
    throw new AuthVerificationError(
      401,
      'TOKEN_MALFORMED',
      'Cabecalho Authorization invalido. Utilize o formato Bearer <token>.'
    );
  }
  return parts[1];
}

function decodeBase64UrlJson(segment: string): Record<string, unknown> {
  try {
    const raw = Buffer.from(segment, 'base64url').toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('not an object');
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new AuthVerificationError(
      401,
      'TOKEN_MALFORMED',
      'Estrutura do token invalida.'
    );
  }
}

function safeEqualText(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Provedor padrao enquanto o provedor oficial de identidade (IdP) da Knight League
 * ainda nao foi definido. Nega acesso por padrao e nunca aceita tokens ficticios.
 */
export class UnconfiguredAuthProvider implements AuthProvider {
  readonly name = 'UNCONFIGURED_DENY_BY_DEFAULT';

  isConfigured(): boolean {
    return false;
  }

  verifyRequest(req: Request): AuthenticatedPrincipal {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AuthVerificationError(
        401,
        'TOKEN_MISSING',
        'Autenticacao obrigatoria. Nenhum token de acesso foi fornecido.'
      );
    }
    throw new AuthVerificationError(
      503,
      'AUTH_PROVIDER_NOT_CONFIGURED',
      'Provedor oficial de autenticacao ainda nao configurado no Knight League Core.'
    );
  }
}

export interface JwtHs256Options {
  readonly secret: string | Buffer;
  readonly issuer?: string | null;
  readonly audience?: string | null;
  readonly clockSkewSeconds?: number;
  readonly nowSeconds?: () => number;
}

/**
 * Verificador JWT HS256 desacoplado e compativel com padroes de seguranca.
 * Deve ser instanciado somente com segredo real via configuracao do servidor
 * (ou chave efemera em memoria em testes automatizados).
 * Nunca le identidade de cabecalhos declarativos do cliente (ex.: X-Actor).
 */
export class JwtHs256AuthProvider implements AuthProvider {
  readonly name = 'JWT_HS256';
  private readonly secret: Buffer;
  private readonly issuer: string | null;
  private readonly audience: string | null;
  private readonly clockSkewSeconds: number;
  private readonly nowSeconds: () => number;

  constructor(options: JwtHs256Options) {
    const keyBuf =
      typeof options.secret === 'string' ? Buffer.from(options.secret, 'utf8') : options.secret;
    if (keyBuf.length < 32) {
      throw new Error('Segredo JWT HS256 insuficiente: minimo de 32 bytes obrigatorio.');
    }
    this.secret = keyBuf;
    this.issuer = options.issuer ?? null;
    this.audience = options.audience ?? null;
    this.clockSkewSeconds = options.clockSkewSeconds ?? 30;
    this.nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));
  }

  isConfigured(): boolean {
    return true;
  }

  verifyRequest(req: Request): AuthenticatedPrincipal {
    const token = extractBearerToken(req);
    if (!token) {
      throw new AuthVerificationError(
        401,
        'TOKEN_MISSING',
        'Autenticacao obrigatoria. Nenhum token de acesso foi fornecido.'
      );
    }

    const segments = token.split('.');
    if (segments.length !== 3 || segments.some((s) => !s)) {
      throw new AuthVerificationError(
        401,
        'TOKEN_MALFORMED',
        'Token de autenticacao malformado.'
      );
    }

    const [headerB64, payloadB64, signatureB64] = segments;
    const header = decodeBase64UrlJson(headerB64);
    if (header.alg !== 'HS256' || (header.typ !== undefined && header.typ !== 'JWT')) {
      throw new AuthVerificationError(
        401,
        'TOKEN_INVALID_SIGNATURE',
        'Algoritmo de assinatura do token nao suportado.'
      );
    }

    const signingInput = `${headerB64}.${payloadB64}`;
    const expectedSig = crypto
      .createHmac('sha256', this.secret)
      .update(signingInput)
      .digest('base64url');

    if (!safeEqualText(expectedSig, signatureB64)) {
      throw new AuthVerificationError(
        401,
        'TOKEN_INVALID_SIGNATURE',
        'Assinatura do token invalida.'
      );
    }

    const payload = decodeBase64UrlJson(payloadB64);
    const now = this.nowSeconds();

    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      throw new AuthVerificationError(
        401,
        'TOKEN_EXPIRED',
        'Token sem claim de expiracao (exp) valida.'
      );
    }
    if (now > payload.exp + this.clockSkewSeconds) {
      throw new AuthVerificationError(401, 'TOKEN_EXPIRED', 'Token de acesso expirado.');
    }

    if (payload.nbf !== undefined) {
      if (typeof payload.nbf !== 'number' || !Number.isFinite(payload.nbf)) {
        throw new AuthVerificationError(
          401,
          'TOKEN_NOT_YET_VALID',
          'Claim nbf do token invalida.'
        );
      }
      if (now + this.clockSkewSeconds < payload.nbf) {
        throw new AuthVerificationError(
          401,
          'TOKEN_NOT_YET_VALID',
          'Token ainda nao esta valido.'
        );
      }
    }

    if (this.issuer) {
      if (payload.iss !== this.issuer) {
        throw new AuthVerificationError(
          401,
          'TOKEN_INVALID_ISSUER',
          'Emissor (iss) do token nao autorizado.'
        );
      }
    }

    if (this.audience) {
      const aud = payload.aud;
      const validAud =
        (typeof aud === 'string' && aud === this.audience) ||
        (Array.isArray(aud) && aud.includes(this.audience));
      if (!validAud) {
        throw new AuthVerificationError(
          401,
          'TOKEN_INVALID_AUDIENCE',
          'Audiencia (aud) do token nao corresponde a este servico.'
        );
      }
    }

    if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 120) {
      throw new AuthVerificationError(
        401,
        'PRINCIPAL_UNRECOGNIZED',
        'Identidade (sub) ausente ou invalida no token.'
      );
    }

    const rawSystem =
      typeof payload.system === 'string' ? (payload.system.trim().toUpperCase() as PrincipalSystem) : 'UNKNOWN';
    const system: PrincipalSystem = VALID_SYSTEMS.has(rawSystem) ? rawSystem : 'UNKNOWN';

    const roles = Array.isArray(payload.roles)
      ? payload.roles.filter((r): r is string => typeof r === 'string' && r.trim().length > 0)
      : [];
    const permissions = Array.isArray(payload.permissions)
      ? payload.permissions.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)
      : [];

    const subject = payload.sub.trim();
    const displayActor =
      typeof payload.name === 'string' && payload.name.trim()
        ? payload.name.trim().slice(0, 80)
        : subject.slice(0, 80);

    return Object.freeze({
      subject,
      displayActor,
      system,
      roles: Object.freeze(roles),
      permissions: Object.freeze(permissions),
      ...(typeof payload.jti === 'string' ? { tokenId: payload.jti } : {}),
      ...(typeof payload.iss === 'string' ? { issuer: payload.iss } : {}),
      ...(typeof payload.aud === 'string' || Array.isArray(payload.aud)
        ? { audience: payload.aud as string | readonly string[] }
        : {}),
      expiresAt: payload.exp,
    });
  }
}

export interface AuditDenialFn {
  (req: Request, action: string, statusCode: number, reason: string): void;
}

/**
 * Tenta autenticar opcionalmente (util para `/health`, que responde payload minimo
 * sem autenticacao e payload completo apenas para chamadores autenticados).
 */
export function createOptionalAuthMiddleware(provider: AuthProvider) {
  return async (req: Request, _res: Response, next: NextFunction) => {
    const authHeader = req.header('authorization');
    if (!authHeader) {
      return next();
    }
    try {
      req.auth = await provider.verifyRequest(req);
    } catch {
      req.auth = undefined;
    }
    next();
  };
}

export function createRequireAuthMiddleware(
  provider: AuthProvider,
  onDenial: AuditDenialFn
) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      req.auth = await provider.verifyRequest(req);
      return next();
    } catch (err) {
      if (err instanceof AuthVerificationError) {
        onDenial(req, 'AUTH_DENIED', err.statusCode, err.code);
        res.status(err.statusCode).json({
          error: {
            code: err.code,
            message: err.message,
          },
        });
        return;
      }
      onDenial(req, 'AUTH_DENIED', 401, 'TOKEN_INVALID');
      res.status(401).json({
        error: {
          code: 'AUTHENTICATION_REQUIRED',
          message: 'Nao foi possivel validar as credenciais de acesso.',
        },
      });
    }
  };
}
