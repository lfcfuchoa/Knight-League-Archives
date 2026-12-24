import {
  CORE_INTEGRATION_CONFIG,
  CoreApiError,
  CoreIntegrationDisabledError,
  hasGameSourceSignal,
  type CoreIntegrationConfig,
} from './integrationConfig';
import {
  defaultClientAuthAdapter,
  type ClientAuthAdapter,
} from './authAdapter';
import type { CoreHttpClient, CoreRequestOptions } from './httpClient';
import {
  CoreContractError,
  OfficialDomainIsolationError,
  type DataSourceOrigin,
} from './states';
import {
  sanitizePathForLog,
  type IntegrationEventSink,
} from './telemetry';

export type CoreClientMode = 'DISABLED' | 'MOCK_TEST' | 'REAL_LOCKED';

export interface CoreClient extends CoreHttpClient {
  readonly mode: CoreClientMode;
  readonly dataSource: DataSourceOrigin | null;
}

export interface CoreRequestInterceptorContext {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly headers: Record<string, string>;
}

export type CoreRequestInterceptor = (
  ctx: CoreRequestInterceptorContext,
) => void | Promise<void>;

export type CoreResponseInterceptor = (ctx: {
  readonly method: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  readonly path: string;
  readonly status: number;
}) => void | Promise<void>;

function isOfficialDomainPath(path: string): boolean {
  const clean = path.split('?')[0] || '/';
  return !clean.startsWith('/game-isolation');
}

function emitEvent(
  sink: IntegrationEventSink | undefined,
  mode: CoreClientMode,
  type: Parameters<IntegrationEventSink>[0]['type'],
  method: string,
  path: string,
  extra?: { status?: number; code?: string },
) {
  sink?.({
    type,
    clientMode: mode,
    method,
    path: sanitizePathForLog(path),
    status: extra?.status,
    code: extra?.code,
    timestamp: new Date().toISOString(),
  });
}

function validateResponse<T>(
  payload: unknown,
  validate: ((p: unknown) => T) | undefined,
  mode: CoreClientMode,
  method: string,
  path: string,
  onEvent?: IntegrationEventSink,
): T {
  if (!validate) return payload as T;
  try {
    return validate(payload);
  } catch (err) {
    emitEvent(onEvent, mode, 'CONTRACT_ERROR', method, path, { code: 'CONTRACT_ERROR' });
    throw new CoreContractError(
      'Resposta incompativel com o contrato oficial esperado.',
      err instanceof Error ? err.message : undefined,
    );
  }
}

/* -------------------------------------------------------------------------- */
/*  1. DisabledCoreClient (PADRAO OBRIGATORIO)                                */
/* -------------------------------------------------------------------------- */

export function createDisabledCoreClient(options?: {
  onEvent?: IntegrationEventSink;
}): CoreClient {
  return {
    mode: 'DISABLED',
    dataSource: null,
    async request<T>(req: CoreRequestOptions<T>): Promise<T> {
      const method = req.method ?? 'GET';
      if (isOfficialDomainPath(req.path) && hasGameSourceSignal(req.headers)) {
        emitEvent(options?.onEvent, 'DISABLED', 'ISOLATION_BLOCKED', method, req.path, {
          code: 'GAME_SOURCE_FORBIDDEN',
        });
        throw new CoreIntegrationDisabledError(
          'GAME_SOURCE_FORBIDDEN',
          'Operacao bloqueada: origens do Knight League Game nao podem acessar dados oficiais.',
        );
      }
      emitEvent(options?.onEvent, 'DISABLED', 'REQUEST_BLOCKED', method, req.path, {
        code: 'INTEGRATION_DISABLED',
      });
      throw new CoreIntegrationDisabledError(
        'INTEGRATION_DISABLED',
        'Integracao com o Knight League Core desativada por padrao nesta versao.',
      );
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  2. MockCoreClient (EXCLUSIVO PARA TESTES LOCAIS ISOLADOS)                 */
/* -------------------------------------------------------------------------- */

export interface MockFixtureEntry {
  readonly status?: number;
  readonly payload: unknown;
}

export interface MockCoreClientOptions {
  /** Exigencia de seguranca: impede ativacao silenciosa em producao. */
  readonly environment: 'test' | 'development' | 'production';
  /** Deve ser explicitamente true; nunca e ativado automaticamente. */
  readonly allowMockMode: boolean;
  readonly allowMockWrites?: boolean;
  readonly fixtures?: Readonly<Record<string, MockFixtureEntry>>;
  readonly authAdapter?: ClientAuthAdapter;
  readonly onEvent?: IntegrationEventSink;
}

/**
 * Adaptador sintetico para testes locais.
 * - Bloqueado em producao.
 * - Nao faz chamadas de rede nem acessa SQLite/producao.
 * - Identifica explicitamente todos os retornos com `dataSource: "MOCK_TEST"`.
 */
export function createMockCoreClient(options: MockCoreClientOptions): CoreClient {
  if (options.environment === 'production') {
    throw new OfficialDomainIsolationError(
      'MOCK_FORBIDDEN_IN_PRODUCTION',
      'MockCoreClient nao pode ser ativado em ambiente de producao.',
    );
  }
  if (!options.allowMockMode) {
    throw new OfficialDomainIsolationError(
      'MOCK_MODE_NOT_AUTHORIZED',
      'MockCoreClient exige ativacao explicita em ambiente de teste isolado.',
    );
  }

  const fixtures = options.fixtures ?? {};

  function tagSynthetic(payload: unknown): unknown {
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      return { ...(payload as Record<string, unknown>), dataSource: 'MOCK_TEST' };
    }
    return payload;
  }

  return {
    mode: 'MOCK_TEST',
    dataSource: 'MOCK_TEST',
    async request<T>(req: CoreRequestOptions<T>): Promise<T> {
      const method = req.method ?? 'GET';
      const cleanPath = req.path.split('?')[0] || '/';
      const official = isOfficialDomainPath(cleanPath);

      // Bloqueia sinais do Knight League Game em rotas oficiais tambem em mock
      if (official && hasGameSourceSignal(req.headers)) {
        emitEvent(options.onEvent, 'MOCK_TEST', 'ISOLATION_BLOCKED', method, cleanPath, {
          code: 'GAME_SOURCE_FORBIDDEN',
        });
        throw new CoreIntegrationDisabledError(
          'GAME_SOURCE_FORBIDDEN',
          'Operacao mock bloqueada: origens do Knight League Game nao podem acessar dados oficiais.',
        );
      }

      const authSystem = options.authAdapter?.getIdentity()?.system;
      if (official && authSystem === 'KNIGHT_LEAGUE_GAME') {
        emitEvent(options.onEvent, 'MOCK_TEST', 'ISOLATION_BLOCKED', method, cleanPath, {
          code: 'GAME_SOURCE_FORBIDDEN',
        });
        throw new CoreIntegrationDisabledError(
          'GAME_SOURCE_FORBIDDEN',
          'Identidade do Knight League Game bloqueada em rota oficial (mock).',
        );
      }

      if (method !== 'GET' && !options.allowMockWrites) {
        emitEvent(options.onEvent, 'MOCK_TEST', 'REQUEST_BLOCKED', method, cleanPath, {
          code: 'WRITE_DISABLED',
        });
        throw new CoreIntegrationDisabledError(
          'WRITE_DISABLED',
          'Escritas permanecem bloqueadas no MockCoreClient por padrao.',
        );
      }

      const key = `${method} ${cleanPath}`;
      const entry = fixtures[key];
      if (!entry) {
        emitEvent(options.onEvent, 'MOCK_TEST', 'REQUEST_ERROR', method, cleanPath, {
          status: 404,
          code: 'MOCK_FIXTURE_NOT_FOUND',
        });
        throw new CoreApiError(404, 'MOCK_FIXTURE_NOT_FOUND', `Fixture sintetica ausente para ${key}.`);
      }

      const status = entry.status ?? 200;
      if (status >= 400) {
        const errPayload = entry.payload as { error?: { code?: string; message?: string } } | null;
        emitEvent(options.onEvent, 'MOCK_TEST', 'REQUEST_ERROR', method, cleanPath, {
          status,
          code: errPayload?.error?.code ?? 'MOCK_ERROR',
        });
        throw new CoreApiError(
          status,
          errPayload?.error?.code ?? 'MOCK_ERROR',
          errPayload?.error?.message ?? `Erro sintetico (${status}).`,
        );
      }

      const validated = validateResponse(
        entry.payload,
        req.validate,
        'MOCK_TEST',
        method,
        cleanPath,
        options.onEvent,
      );

      emitEvent(options.onEvent, 'MOCK_TEST', 'REQUEST_SUCCESS', method, cleanPath, { status });
      return tagSynthetic(validated) as T;
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  3. RealCoreClient (ESTRUTURALMENTE PREPARADO E BLOQUEADO NA 02.8-B)       */
/* -------------------------------------------------------------------------- */

export interface RealCoreClientOptions {
  readonly config?: CoreIntegrationConfig;
  readonly authAdapter?: ClientAuthAdapter;
  readonly requestInterceptors?: readonly CoreRequestInterceptor[];
  readonly responseInterceptors?: readonly CoreResponseInterceptor[];
  readonly onEvent?: IntegrationEventSink;
  /**
   * Trava estrutural da Missao 02.8-B.
   * Permanece obrigatoriamente `false` ate autorizacao formal e conclusao
   * das dependencias externas (IdP, HTTPS, RBAC e ALLOWED_ORIGINS).
   */
  readonly activationAuthorized?: boolean;
  readonly fetchImpl?: typeof fetch;
}

function validateRealCoreConfig(
  config: CoreIntegrationConfig,
  authAdapter: ClientAuthAdapter,
  activationAuthorized: boolean,
): void {
  if (!activationAuthorized) {
    throw new CoreIntegrationDisabledError(
      'INTEGRATION_DISABLED',
      'RealCoreClient esta estruturalmente preparado, mas bloqueado nesta versao (Missao 02.8-B).',
    );
  }
  if (!config.integrationEnabled) {
    throw new CoreIntegrationDisabledError(
      'INTEGRATION_DISABLED',
      'Integracao com o Knight League Core permanece desativada.',
    );
  }
  if (!config.baseUrl) {
    throw new CoreIntegrationDisabledError(
      'MISSING_BASE_URL',
      'URL HTTPS oficial do Knight League Core nao configurada.',
    );
  }
  let parsed: URL;
  try {
    parsed = new URL(config.baseUrl);
  } catch {
    throw new CoreIntegrationDisabledError(
      'MISSING_BASE_URL',
      'URL oficial do Knight League Core e invalida.',
    );
  }
  if (parsed.protocol !== 'https:') {
    throw new CoreIntegrationDisabledError(
      'INTEGRATION_DISABLED',
      'RealCoreClient exige URL HTTPS oficial (HTTP inseguro nao e permitido).',
    );
  }
  if (!authAdapter.isConfigured()) {
    throw new CoreIntegrationDisabledError(
      'INTEGRATION_DISABLED',
      'Provedor oficial de autenticacao ainda nao configurado no frontend.',
    );
  }
}

export function createRealCoreClient(options: RealCoreClientOptions = {}): CoreClient {
  const config = options.config ?? CORE_INTEGRATION_CONFIG;
  const authAdapter = options.authAdapter ?? defaultClientAuthAdapter;
  const activationAuthorized = Boolean(options.activationAuthorized);
  const fetchImpl = options.fetchImpl ?? ((...args: Parameters<typeof fetch>) => globalThis.fetch(...args));

  return {
    mode: 'REAL_LOCKED',
    dataSource: 'OFFICIAL_CORE',
    async request<T>(req: CoreRequestOptions<T>): Promise<T> {
      const method = req.method ?? 'GET';
      const cleanPath = req.path.split('?')[0] || '/';
      const official = isOfficialDomainPath(cleanPath);

      // 1. Trava de ativacao + validacao de pre-requisitos externos
      validateRealCoreConfig(config, authAdapter, activationAuthorized);

      // 2. Bloqueio de escrita/leitura e sinais declarativos do Game
      if (official && hasGameSourceSignal(req.headers)) {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'ISOLATION_BLOCKED', method, cleanPath, {
          code: 'GAME_SOURCE_FORBIDDEN',
        });
        throw new CoreIntegrationDisabledError(
          'GAME_SOURCE_FORBIDDEN',
          'Operacao bloqueada: sinais do Knight League Game nao podem acessar dados oficiais.',
        );
      }

      if (method === 'GET' && !config.readOperationsEnabled) {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'REQUEST_BLOCKED', method, cleanPath, {
          code: 'READ_DISABLED',
        });
        throw new CoreIntegrationDisabledError(
          'READ_DISABLED',
          'Leituras reais do Knight League Core permanecem desativadas.',
        );
      }

      if (method !== 'GET' && !config.writeOperationsEnabled) {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'REQUEST_BLOCKED', method, cleanPath, {
          code: 'WRITE_DISABLED',
        });
        throw new CoreIntegrationDisabledError(
          'WRITE_DISABLED',
          'Escritas reais no Knight League Core permanecem desativadas.',
        );
      }

      // 3. Autenticacao in-memory + verificacao de origem do sistema autenticado
      const authStatus = authAdapter.getStatus();
      if (authStatus === 'PROVIDER_ERROR') {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'AUTH_ERROR', method, cleanPath, {
          status: 503,
          code: 'AUTH_PROVIDER_ERROR',
        });
        throw new CoreApiError(503, 'AUTH_PROVIDER_ERROR', 'Falha no provedor oficial de autenticacao.');
      }
      if (authStatus === 'EXPIRED') {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'AUTH_ERROR', method, cleanPath, {
          status: 401,
          code: 'SESSION_EXPIRED',
        });
        throw new CoreApiError(401, 'SESSION_EXPIRED', 'Sessao expirada.');
      }
      const token = authAdapter.getAccessToken();
      const identity = authAdapter.getIdentity();
      if (authStatus !== 'AUTHENTICATED' || !token) {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'AUTH_ERROR', method, cleanPath, {
          status: 401,
          code: 'TOKEN_MISSING',
        });
        throw new CoreApiError(401, 'TOKEN_MISSING', 'Autenticacao obrigatoria.');
      }

      if (official && identity?.system === 'KNIGHT_LEAGUE_GAME') {
        emitEvent(options.onEvent, 'REAL_LOCKED', 'ISOLATION_BLOCKED', method, cleanPath, {
          code: 'GAME_SOURCE_FORBIDDEN',
        });
        throw new CoreIntegrationDisabledError(
          'GAME_SOURCE_FORBIDDEN',
          'Identidade autenticada do Knight League Game bloqueada em rota oficial.',
        );
      }

      // 4. Montagem segura de cabecalhos (nunca aceita override de Authorization por chamada)
      const headers: Record<string, string> = {
        Accept: 'application/json',
        ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...(req.headers ?? {}),
        Authorization: `Bearer ${token}`,
      };

      for (const interceptor of options.requestInterceptors ?? []) {
        await interceptor({ method, path: cleanPath, headers });
      }

      const normalizedBase = (config.baseUrl as string).replace(/\/+$/, '');
      const normalizedPath = cleanPath.startsWith('/') ? cleanPath : `/${cleanPath}`;
      const url = new URL(`${normalizedBase}${normalizedPath}`);
      if (req.query) {
        for (const [k, v] of Object.entries(req.query)) {
          if (v !== undefined) url.searchParams.set(k, String(v));
        }
      }

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);
      emitEvent(options.onEvent, 'REAL_LOCKED', 'REQUEST_START', method, cleanPath);

      try {
        const res = await fetchImpl(url.toString(), {
          method,
          headers,
          body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
          signal: req.signal ?? controller.signal,
        });

        for (const interceptor of options.responseInterceptors ?? []) {
          await interceptor({ method, path: cleanPath, status: res.status });
        }

        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const err = payload?.error;
          const code = typeof err?.code === 'string' ? err.code : 'REQUEST_FAILED';
          emitEvent(options.onEvent, 'REAL_LOCKED', 'REQUEST_ERROR', method, cleanPath, {
            status: res.status,
            code,
          });
          throw new CoreApiError(
            res.status,
            code,
            typeof err?.message === 'string' ? err.message : `Falha na requisicao (${res.status}).`,
            err?.details,
          );
        }

        const validated = validateResponse(
          payload,
          req.validate,
          'REAL_LOCKED',
          method,
          cleanPath,
          options.onEvent,
        );
        emitEvent(options.onEvent, 'REAL_LOCKED', 'REQUEST_SUCCESS', method, cleanPath, {
          status: res.status,
        });
        return validated;
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

/**
 * Fabrica padrao da camada de integracao.
 * Retorna sempre DisabledCoreClient por padrao e nunca faz fallback automatico para mock.
 */
export function createCoreClient(
  mode: CoreClientMode = 'DISABLED',
  options?: {
    mock?: MockCoreClientOptions;
    real?: RealCoreClientOptions;
    onEvent?: IntegrationEventSink;
  },
): CoreClient {
  if (mode === 'MOCK_TEST') {
    if (!options?.mock) {
      throw new OfficialDomainIsolationError(
        'MOCK_MODE_NOT_AUTHORIZED',
        'Opcoes explicitas sao obrigatorias para criar MockCoreClient.',
      );
    }
    return createMockCoreClient({ ...options.mock, onEvent: options.mock.onEvent ?? options.onEvent });
  }
  if (mode === 'REAL_LOCKED') {
    return createRealCoreClient({ ...options?.real, onEvent: options?.real?.onEvent ?? options?.onEvent });
  }
  return createDisabledCoreClient({ onEvent: options?.onEvent });
}

export const defaultCoreClient: CoreClient = createCoreClient('DISABLED');
