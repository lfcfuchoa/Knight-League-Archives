import crypto from 'node:crypto';
import { JwtHs256AuthProvider } from '../server/security/auth.ts';
import type { PrincipalSystem } from '../server/security/types.ts';

export interface TestJwtClaims {
  sub?: string;
  name?: string;
  system?: PrincipalSystem | string;
  roles?: string[];
  permissions?: string[];
  iss?: string;
  aud?: string | string[];
  exp?: number;
  nbf?: number;
  jti?: string;
}

/**
 * Gera uma chave efemera em memoria exclusiva para testes automatizados.
 * Nenhuma credencial fixa ou segredo de producao e armazenado no repositorio.
 */
export function createEphemeralTestAuth(options?: {
  issuer?: string;
  audience?: string;
  roleBindings?: Record<string, string[]>;
}) {
  const secret = crypto.randomBytes(32);
  const issuer = options?.issuer ?? 'https://idp.test.invalid';
  const audience = options?.audience ?? 'knight-league-core-test';
  const provider = new JwtHs256AuthProvider({
    secret,
    issuer,
    audience,
    clockSkewSeconds: 5,
  });

  function sign(
    claims: TestJwtClaims,
    headerOverride?: Record<string, unknown>,
    secretOverride?: Buffer
  ): string {
    const now = Math.floor(Date.now() / 1000);
    const header = { alg: 'HS256', typ: 'JWT', ...(headerOverride ?? {}) };
    const payload = {
      sub: 'test-subject',
      system: 'OFFICIAL_ADMIN',
      iss: issuer,
      aud: audience,
      exp: now + 300,
      ...claims,
    };
    const h = Buffer.from(JSON.stringify(header)).toString('base64url');
    const p = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto
      .createHmac('sha256', secretOverride ?? secret)
      .update(`${h}.${p}`)
      .digest('base64url');
    return `${h}.${p}.${sig}`;
  }

  return {
    provider,
    issuer,
    audience,
    roleBindings: options?.roleBindings ?? {},
    sign,
  };
}
