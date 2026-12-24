/**
 * Adaptador de autenticacao do frontend alinhado a arquitetura da Missao 02.8-A.
 *
 * Regras estritas:
 * - Nunca armazena tokens em localStorage ou sessionStorage.
 * - Nunca inventa provedor oficial, credenciais, issuer, audience ou chaves JWT.
 * - Identidade no cliente e apenas informativa; autorizacao sempre ocorre no servidor.
 */

export type ClientSystem =
  | 'OFFICIAL_PORTAL'
  | 'OFFICIAL_ADMIN'
  | 'KNIGHT_LEAGUE_GAME'
  | 'UNKNOWN';

export type ClientAuthStatus =
  | 'UNAUTHENTICATED'
  | 'AUTHENTICATED'
  | 'EXPIRED'
  | 'PROVIDER_UNCONFIGURED'
  | 'PROVIDER_ERROR';

export interface ClientIdentity {
  readonly subject: string;
  readonly system: ClientSystem;
  readonly expiresAt?: number;
}

export interface ClientAuthAdapter {
  readonly name: string;
  isConfigured(): boolean;
  getStatus(): ClientAuthStatus;
  getIdentity(): ClientIdentity | null;
  /** Retorna o token exclusivamente em memoria (nunca via localStorage/sessionStorage). */
  getAccessToken(): string | null;
}

/**
 * Adaptador padrao enquanto o provedor oficial de identidade nao foi definido.
 */
export class UnconfiguredClientAuthAdapter implements ClientAuthAdapter {
  readonly name = 'UNCONFIGURED_CLIENT_AUTH';

  isConfigured(): boolean {
    return false;
  }

  getStatus(): ClientAuthStatus {
    return 'PROVIDER_UNCONFIGURED';
  }

  getIdentity(): ClientIdentity | null {
    return null;
  }

  getAccessToken(): string | null {
    return null;
  }
}

export interface InMemorySessionOptions {
  readonly initialToken?: string | null;
  readonly initialIdentity?: ClientIdentity | null;
  readonly providerError?: boolean;
  readonly nowSeconds?: () => number;
}

/**
 * Adaptador em memoria para testes isolados ou futura integracao com um IdP oficial.
 * Nao realiza autenticacao criptografica no cliente nem persiste credenciais no browser.
 */
export function createInMemoryClientAuthAdapter(
  options: InMemorySessionOptions = {},
): ClientAuthAdapter & {
  setSession(token: string | null, identity: ClientIdentity | null): void;
  clearSession(): void;
} {
  let token: string | null = options.initialToken ?? null;
  let identity: ClientIdentity | null = options.initialIdentity ?? null;
  let hasProviderError = Boolean(options.providerError);
  const nowSeconds = options.nowSeconds ?? (() => Math.floor(Date.now() / 1000));

  function isExpired(): boolean {
    if (!identity?.expiresAt) return false;
    return nowSeconds() >= identity.expiresAt;
  }

  return {
    name: 'IN_MEMORY_SESSION_ADAPTER',
    isConfigured: () => true,
    getStatus: () => {
      if (hasProviderError) return 'PROVIDER_ERROR';
      if (!token || !identity) return 'UNAUTHENTICATED';
      if (isExpired()) return 'EXPIRED';
      return 'AUTHENTICATED';
    },
    getIdentity: () => (token && identity && !isExpired() ? identity : null),
    getAccessToken: () => (hasProviderError || !token || isExpired() ? null : token),
    setSession(nextToken, nextIdentity) {
      hasProviderError = false;
      token = nextToken;
      identity = nextIdentity;
    },
    clearSession() {
      token = null;
      identity = null;
    },
  };
}

export const defaultClientAuthAdapter: ClientAuthAdapter = new UnconfiguredClientAuthAdapter();
