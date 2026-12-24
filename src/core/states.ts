import { CoreApiError, CoreIntegrationDisabledError } from './integrationConfig';
import type { CoreQueryState } from './dto';

/**
 * Estados padronizados de comunicacao Frontend <-> Knight League Core (Missao 02.8-B).
 * Erros de autenticacao, permissao, contrato ou rede nunca sao mascarados como EMPTY ou SUCCESS.
 */
export type IntegrationStatus =
  | 'IDLE'
  | 'LOADING'
  | 'SUCCESS'
  | 'EMPTY'
  | 'UNAVAILABLE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'VALIDATION_ERROR'
  | 'SERVER_ERROR'
  | 'NETWORK_ERROR'
  | 'CONTRACT_ERROR';

export type DataSourceOrigin = 'OFFICIAL_CORE' | 'MOCK_TEST';

export interface IntegrationState<T> {
  readonly status: IntegrationStatus;
  readonly data?: T;
  readonly dataSource?: DataSourceOrigin;
  readonly code?: string;
  readonly message?: string;
  readonly retryable?: boolean;
}

export class CoreContractError extends Error {
  readonly code = 'CONTRACT_ERROR';
  readonly details?: unknown;

  constructor(message: string, details?: unknown) {
    super(message);
    this.name = 'CoreContractError';
    this.details = details;
  }
}

export class OfficialDomainIsolationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'OfficialDomainIsolationError';
    this.code = code;
  }
}

/**
 * Impede que dados sinteticos de teste (MOCK_TEST) sejam exibidos ou gravados
 * como se fossem registros oficiais do Campeonato.
 */
export function assertOfficialDataSource<T>(state: IntegrationState<T>): void {
  if (state.dataSource === 'MOCK_TEST') {
    throw new OfficialDomainIsolationError(
      'MOCK_DATA_FORBIDDEN_IN_OFFICIAL_CONTEXT',
      'Dados sinteticos (MOCK_TEST) nao podem ser apresentados ou gravados como dados oficiais.',
    );
  }
}

export function isEmptyPayload(data: unknown): boolean {
  if (data === null || data === undefined) return true;
  if (Array.isArray(data)) return data.length === 0;
  if (typeof data === 'object' && 'data' in data) {
    const inner = (data as { data: unknown }).data;
    if (inner === null || inner === undefined) return true;
    if (Array.isArray(inner)) return inner.length === 0;
  }
  return false;
}

export function mapErrorToIntegrationState<T>(err: unknown): IntegrationState<T> {
  if (err instanceof CoreIntegrationDisabledError) {
    if (err.reason === 'GAME_SOURCE_FORBIDDEN') {
      return {
        status: 'FORBIDDEN',
        code: err.reason,
        message: 'Acesso bloqueado: dados ou origens do Knight League Game não podem acessar domínios oficiais.',
        retryable: false,
      };
    }
    return {
      status: 'UNAVAILABLE',
      code: err.reason,
      message: 'O serviço oficial ainda não está conectado nesta versão.',
      retryable: false,
    };
  }

  if (err instanceof OfficialDomainIsolationError) {
    return {
      status: 'FORBIDDEN',
      code: err.code,
      message: 'Operação bloqueada pela política de isolamento de dados oficiais.',
      retryable: false,
    };
  }

  if (err instanceof CoreContractError || (err instanceof Error && err.name === 'ZodError')) {
    return {
      status: 'CONTRACT_ERROR',
      code: 'CONTRACT_ERROR',
      message: 'A resposta recebida não corresponde ao contrato oficial esperado.',
      retryable: false,
    };
  }

  if (err instanceof CoreApiError) {
    if (err.status === 401) {
      return {
        status: 'UNAUTHORIZED',
        code: err.code,
        message: 'Autenticação necessária ou sessão expirada para acessar estes dados.',
        retryable: false,
      };
    }
    if (err.status === 403) {
      return {
        status: 'FORBIDDEN',
        code: err.code,
        message: 'Você não possui permissão para acessar esta operação.',
        retryable: false,
      };
    }
    if (err.status === 400 || err.status === 404 || err.status === 409 || err.status === 413 || err.status === 422) {
      return {
        status: 'VALIDATION_ERROR',
        code: err.code,
        message: 'A solicitação não pôde ser processada com os parâmetros fornecidos.',
        retryable: false,
      };
    }
    if (err.status === 429) {
      return {
        status: 'UNAVAILABLE',
        code: err.code,
        message: 'Muitas solicitações em sequência. Aguarde antes de tentar novamente.',
        retryable: true,
      };
    }
    if (err.status >= 500) {
      return {
        status: 'SERVER_ERROR',
        code: err.code,
        message: 'O serviço oficial encontrou um erro interno temporário.',
        retryable: true,
      };
    }
  }

  if (err instanceof Error && (err.name === 'AbortError' || err.name === 'TypeError')) {
    return {
      status: 'NETWORK_ERROR',
      code: 'NETWORK_ERROR',
      message: 'Não foi possível estabelecer conexão com o serviço oficial.',
      retryable: true,
    };
  }

  return {
    status: 'NETWORK_ERROR',
    code: 'REQUEST_ERROR',
    message: 'Falha inesperada na comunicação com o serviço.',
    retryable: true,
  };
}

/**
 * Converte o estado padronizado da Missao 02.8-B para o formato legado CoreQueryState<T>,
 * preservando compatibilidade com componentes existentes.
 */
export function toLegacyQueryState<T>(state: IntegrationState<T>): CoreQueryState<T> {
  switch (state.status) {
    case 'IDLE':
    case 'UNAVAILABLE':
      return { status: 'awaiting-contract' };
    case 'LOADING':
      return { status: 'loading' };
    case 'EMPTY':
      return { status: 'empty' };
    case 'UNAUTHORIZED':
    case 'FORBIDDEN':
      return { status: 'authentication', message: state.message };
    case 'SUCCESS':
      return state.data !== undefined
        ? { status: 'ready', data: state.data }
        : { status: 'empty' };
    case 'VALIDATION_ERROR':
    case 'SERVER_ERROR':
    case 'NETWORK_ERROR':
    case 'CONTRACT_ERROR':
      return {
        status: 'error',
        code: state.code,
        message: state.message ?? 'Não foi possível consultar os dados oficiais.',
      };
  }
}
