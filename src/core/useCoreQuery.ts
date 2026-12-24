import { useCallback, useEffect, useRef, useState } from 'react';
import { CORE_INTEGRATION_CONFIG } from './integrationConfig';
import type { CoreQueryState } from './dto';
import {
  isEmptyPayload,
  mapErrorToIntegrationState,
  toLegacyQueryState,
  type IntegrationState,
} from './states';

const memoryCache = new Map<string, { data: unknown; cachedAt: number }>();
const DEFAULT_TTL_MS = 30_000;

export function clearCoreQueryCache() {
  memoryCache.clear();
}

export interface UseCoreQueryOptions {
  enabled?: boolean;
  ttlMs?: number;
}

/**
 * Gerenciador de estado de consulta preparado para integracao futura.
 * Enquanto CORE_INTEGRATION_CONFIG mantiver integracao/leitura desativadas,
 * retorna imediatamente `UNAVAILABLE` (`awaiting-contract`) sem chamar `fetch`
 * e sem recorrer a mocks.
 */
export function useCoreQuery<T>(
  cacheKey: string,
  fetcher: () => Promise<T>,
  options: UseCoreQueryOptions = {},
): {
  state: CoreQueryState<T>;
  integrationState: IntegrationState<T>;
  retry: () => void;
} {
  const { enabled = true, ttlMs = DEFAULT_TTL_MS } = options;
  const canQuery =
    enabled &&
    CORE_INTEGRATION_CONFIG.integrationEnabled &&
    CORE_INTEGRATION_CONFIG.readOperationsEnabled &&
    Boolean(CORE_INTEGRATION_CONFIG.baseUrl);

  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  const [integrationState, setIntegrationState] = useState<IntegrationState<T>>(() =>
    canQuery ? { status: 'LOADING' } : { status: 'UNAVAILABLE', code: 'INTEGRATION_DISABLED' },
  );
  const [nonce, setNonce] = useState(0);

  const retry = useCallback(() => {
    memoryCache.delete(cacheKey);
    setNonce((n) => n + 1);
  }, [cacheKey]);

  useEffect(() => {
    if (!canQuery) {
      setIntegrationState((prev) =>
        prev.status === 'UNAVAILABLE' && prev.code === 'INTEGRATION_DISABLED'
          ? prev
          : { status: 'UNAVAILABLE', code: 'INTEGRATION_DISABLED' },
      );
      return;
    }

    const cached = memoryCache.get(cacheKey);
    if (cached && Date.now() - cached.cachedAt < ttlMs) {
      setIntegrationState((prev) =>
        prev.status === 'SUCCESS' && Object.is(prev.data, cached.data)
          ? prev
          : { status: 'SUCCESS', data: cached.data as T, dataSource: 'OFFICIAL_CORE' },
      );
      return;
    }

    let cancelled = false;
    setIntegrationState((prev) => (prev.status === 'LOADING' ? prev : { status: 'LOADING' }));

    fetcherRef
      .current()
      .then((data) => {
        if (cancelled) return;
        if (isEmptyPayload(data)) {
          setIntegrationState((prev) => (prev.status === 'EMPTY' ? prev : { status: 'EMPTY' }));
          return;
        }
        memoryCache.set(cacheKey, { data, cachedAt: Date.now() });
        setIntegrationState({ status: 'SUCCESS', data, dataSource: 'OFFICIAL_CORE' });
      })
      .catch((err) => {
        if (cancelled) return;
        setIntegrationState(mapErrorToIntegrationState<T>(err));
      });

    return () => {
      cancelled = true;
    };
  }, [cacheKey, canQuery, nonce, ttlMs]);

  return {
    state: toLegacyQueryState(integrationState),
    integrationState,
    retry,
  };
}
