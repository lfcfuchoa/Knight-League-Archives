import type { Request } from 'express';

export type PrincipalSystem =
  | 'OFFICIAL_PORTAL'
  | 'OFFICIAL_ADMIN'
  | 'KNIGHT_LEAGUE_GAME'
  | 'UNKNOWN';

export type Permission =
  | 'official:read'
  | 'official:write'
  | 'official:results:write'
  | 'official:people:pii:read'
  | 'official:people:pii:write'
  | 'official:rules:manage'
  | 'official:audit:read'
  | 'game:sandbox:read'
  | 'game:sandbox:write'
  | 'admin:system';

export interface AuthenticatedPrincipal {
  readonly subject: string;
  readonly displayActor: string;
  readonly system: PrincipalSystem;
  readonly roles: readonly string[];
  readonly permissions: readonly string[];
  readonly tokenId?: string;
  readonly issuer?: string;
  readonly audience?: string | readonly string[];
  readonly expiresAt?: number;
}

export type AuthFailureCode =
  | 'TOKEN_MISSING'
  | 'TOKEN_MALFORMED'
  | 'TOKEN_INVALID_SIGNATURE'
  | 'TOKEN_EXPIRED'
  | 'TOKEN_NOT_YET_VALID'
  | 'TOKEN_INVALID_ISSUER'
  | 'TOKEN_INVALID_AUDIENCE'
  | 'AUTH_PROVIDER_NOT_CONFIGURED'
  | 'PRINCIPAL_UNRECOGNIZED';

export class AuthVerificationError extends Error {
  readonly statusCode: number;
  readonly code: AuthFailureCode;

  constructor(statusCode: number, code: AuthFailureCode, message: string) {
    super(message);
    this.name = 'AuthVerificationError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface AuthProvider {
  readonly name: string;
  isConfigured(): boolean;
  verifyRequest(req: Request): AuthenticatedPrincipal | Promise<AuthenticatedPrincipal>;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      auth?: AuthenticatedPrincipal;
    }
  }
}
