import {
  CORE_INTEGRATION_CONFIG,
  CoreApiError,
  assertCoreRequestAllowed,
  type CoreIntegrationConfig,
} from './integrationConfig';

export interface CoreRequestOptions<T> {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  headers?: Record<string, string>;
  validate?: (payload: unknown) => T;
  signal?: AbortSignal;
}

export interface CoreHttpClient {
  request<T>(options: CoreRequestOptions<T>): Promise<T>;
}

function buildUrl(
  baseUrl: string,
  path: string,
  query?: Record<string, string | number | boolean | undefined>,
): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${normalizedBase}${normalizedPath}`);
  if (query) {
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) {
        url.searchParams.set(key, String(value));
      }
    }
  }
  return url.toString();
}

export function createCoreHttpClient(
  config: CoreIntegrationConfig = CORE_INTEGRATION_CONFIG,
  fetchImpl: typeof fetch = (...args) => globalThis.fetch(...args),
): CoreHttpClient {
  return {
    async request<T>(options: CoreRequestOptions<T>): Promise<T> {
      const method = options.method ?? 'GET';
      // Sempre valida antes de qualquer chamada de rede.
      assertCoreRequestAllowed(method, options.path, config, options.headers);

      const url = buildUrl(config.baseUrl as string, options.path, options.query);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.timeoutMs);

      const mergedSignal = options.signal ?? controller.signal;
      try {
        const res = await fetchImpl(url, {
          method,
          headers: {
            Accept: 'application/json',
            ...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
            ...(options.headers ?? {}),
          },
          body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
          signal: mergedSignal,
        });

        const payload = await res.json().catch(() => null);
        if (!res.ok) {
          const err = payload?.error;
          throw new CoreApiError(
            res.status,
            typeof err?.code === 'string' ? err.code : 'REQUEST_FAILED',
            typeof err?.message === 'string'
              ? err.message
              : `Falha na requisicao (${res.status}).`,
            err?.details,
          );
        }

        return options.validate ? options.validate(payload) : (payload as T);
      } finally {
        clearTimeout(timeout);
      }
    },
  };
}

export const coreHttpClient = createCoreHttpClient(CORE_INTEGRATION_CONFIG);
