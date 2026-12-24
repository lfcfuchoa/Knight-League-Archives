export interface CoreIntegrationConfig {
  readonly baseUrl: string | null;
  readonly integrationEnabled: boolean;
  readonly readOperationsEnabled: boolean;
  readonly writeOperationsEnabled: boolean;
  readonly timeoutMs: number;
  readonly allowGameWritesToOfficialDomains: boolean;
}

/**
 * Configuracao oficial da Missao 02.7.
 * A integracao com o Knight League Core permanece EXPLICITAMENTE DESATIVADA.
 * Nenhuma chamada HTTP real ou operacao de escrita e executada.
 */
export const CORE_INTEGRATION_CONFIG: CoreIntegrationConfig = Object.freeze({
  baseUrl: null,
  integrationEnabled: false,
  readOperationsEnabled: false,
  writeOperationsEnabled: false,
  timeoutMs: 10000,
  allowGameWritesToOfficialDomains: false,
});

export type CoreIntegrationBlockedReason =
  | 'INTEGRATION_DISABLED'
  | 'MISSING_BASE_URL'
  | 'READ_DISABLED'
  | 'WRITE_DISABLED'
  | 'GAME_SOURCE_FORBIDDEN';

export class CoreIntegrationDisabledError extends Error {
  readonly reason: CoreIntegrationBlockedReason;

  constructor(reason: CoreIntegrationBlockedReason, message: string) {
    super(message);
    this.name = 'CoreIntegrationDisabledError';
    this.reason = reason;
  }
}

export class CoreApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = 'CoreApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const GAME_SOURCE_TOKENS = [
  'KNIGHT_LEAGUE_GAME',
  'GAME_ENGINE',
  'GAME_SIMULATION',
  'GAME_SANDBOX',
  'KL_GAME',
] as const;

export function hasGameSourceSignal(headers?: Record<string, string>): boolean {
  if (!headers) return false;
  for (const [key, value] of Object.entries(headers)) {
    const k = key.toLowerCase();
    if (k === 'x-source-system' || k === 'x-origin-system') {
      const upper = String(value).toUpperCase();
      if (GAME_SOURCE_TOKENS.some((tok) => upper.includes(tok))) {
        return true;
      }
    }
  }
  return false;
}

export function assertCoreRequestAllowed(
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE',
  path: string,
  config: CoreIntegrationConfig = CORE_INTEGRATION_CONFIG,
  headers?: Record<string, string>,
): void {
  const isOfficialDomain = !path.startsWith('/game-isolation');
  if (isOfficialDomain && !config.allowGameWritesToOfficialDomains && hasGameSourceSignal(headers)) {
    throw new CoreIntegrationDisabledError(
      'GAME_SOURCE_FORBIDDEN',
      'Operacao bloqueada: origens do Knight League Game nao podem acessar ou alterar dados oficiais do Campeonato.',
    );
  }
  if (!config.integrationEnabled) {
    throw new CoreIntegrationDisabledError(
      'INTEGRATION_DISABLED',
      'Integracao com o Knight League Core desativada nesta versao (Missao 02.7).',
    );
  }
  if (!config.baseUrl) {
    throw new CoreIntegrationDisabledError(
      'MISSING_BASE_URL',
      'URL HTTPS oficial do Knight League Core ainda nao foi configurada (baseUrl = null).',
    );
  }
  if (method === 'GET' && !config.readOperationsEnabled) {
    throw new CoreIntegrationDisabledError(
      'READ_DISABLED',
      'Operacoes de leitura do Knight League Core permanecem desativadas.',
    );
  }
  if (method !== 'GET' && !config.writeOperationsEnabled) {
    throw new CoreIntegrationDisabledError(
      'WRITE_DISABLED',
      'Operacoes de escrita no Knight League Core permanecem desativadas.',
    );
  }
}
