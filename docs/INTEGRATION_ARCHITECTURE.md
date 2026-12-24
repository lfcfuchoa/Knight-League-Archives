# Arquitetura de Integração — Frontend ↔ Knight League Core (Missão 02.8-B)

> **Estado atual:** **INTEGRAÇÃO REAL DESATIVADA** (`baseUrl: null`, `integrationEnabled: false`, `readOperationsEnabled: false`, `writeOperationsEnabled: false`, `allowGameWritesToOfficialDomains: false`).

## 1. Visão Geral

A camada desacoplada em `src/core/` separa explicitamente a interface institucional (`src/league/`) da comunicação futura com o Knight League Core, garantindo que nenhuma página da UI chame `fetch()` diretamente ou referencie `/api/v1`.

```
UI (src/league/* + DataStatePanel)
        │
        ▼
Hook de consulta (src/core/useCoreQuery.ts)
        │  └── mapeia erros via states.ts (11 estados padronizados)
        ▼
Serviços por domínio (src/core/services.ts — 17 métodos GET)
        │  └── validadores Zod em runtime (src/core/validators.ts)
        ▼
Adaptador de Cliente (src/core/clients.ts)
  ├── DisabledCoreClient   [PADRÃO OBRIGATÓRIO — sem rede, sem mock]
  ├── MockCoreClient       [TESTES LOCAIS — bloqueado em produção, dataSource: "MOCK_TEST"]
  └── RealCoreClient       [PREPARADO E TRAVADO — activationAuthorized: false, HTTPS-only]
        │
        ├── Adaptador de Autenticação (src/core/authAdapter.ts — somente em memória)
        ├── Travas de Configuração (src/core/integrationConfig.ts — congeladas via Object.freeze)
        └── Telemetria Sanitizada (src/core/telemetry.ts — sem tokens/PII/query strings)
```

## 2. Módulos da Camada `src/core/`

| Arquivo | Responsabilidade |
|---|---|
| `src/core/integrationConfig.ts` | Configuração congelada (`CORE_INTEGRATION_CONFIG`), erros tipados (`CoreIntegrationDisabledError`, `CoreApiError`), detecção declarativa de origem Game (`hasGameSourceSignal`) e guarda `assertCoreRequestAllowed`. |
| `src/core/authAdapter.ts` | Interface `ClientAuthAdapter`, padrão `UnconfiguredClientAuthAdapter` e `createInMemoryClientAuthAdapter` (sem `localStorage`/`sessionStorage`, sem IdP inventado). |
| `src/core/states.ts` | Os 11 estados padronizados (`IntegrationStatus`), `CoreContractError`, `OfficialDomainIsolationError`, `assertOfficialDataSource`, `isEmptyPayload`, `mapErrorToIntegrationState` e compatibilidade `toLegacyQueryState`. |
| `src/core/telemetry.ts` | `sanitizeTechnicalMetadata`, `sanitizePathForLog` e `createBufferedEventLogger` com redação de `token`, `secret`, `password`, `authorization`, `cookie`, `credential`, `api_key`, `document_code` e `Bearer`. |
| `src/core/clients.ts` | Implementa `DisabledCoreClient`, `MockCoreClient` e `RealCoreClient`, fábrica `createCoreClient` e instância padrão `defaultCoreClient`. |
| `src/core/httpClient.ts` | Tipos `CoreHttpClient` / `CoreRequestOptions` e cliente legado protegido por `assertCoreRequestAllowed`. |
| `src/core/dto.ts` | DTOs TypeScript derivados estritamente de `docs/openapi.yaml` (Missão 02.6), preservando exceções documentadas (`C07`, `C08`, `C11`, `C14`). |
| `src/core/validators.ts` | Schemas Zod para validação de envelopes e payloads em runtime, incluindo `CoreHealthMinimalSchema` (02.8-A) e `normalizeSqliteFlag`. |
| `src/core/services.ts` | 13 agrupamentos de domínio com 17 métodos de leitura (`GET`), todos com validação Zod anexada e vinculados ao `defaultCoreClient` (`DisabledCoreClient`). |
| `src/core/useCoreQuery.ts` | Hook React usando `IntegrationState<T>` internamente, `useRef(fetcher)` (evita loops de renderização), cache em memória com TTL e zero fallback para mocks. |

## 3. Os Três Adaptadores de Cliente

1. **`DisabledCoreClient` (`mode: 'DISABLED'`, `dataSource: null`)**
   - Instância padrão (`defaultCoreClient`) usada por `coreServices`.
   - Bloqueia sinais do Knight League Game em rotas oficiais (`GAME_SOURCE_FORBIDDEN`).
   - Rejeita todas as demais requisições com `INTEGRATION_DISABLED` antes de qualquer chamada de rede.
   - Nunca recorre a dados sintéticos ou caches locais.

2. **`MockCoreClient` (`mode: 'MOCK_TEST'`, `dataSource: 'MOCK_TEST'`)**
   - Exige `allowMockMode: true` explícito e lança `MOCK_FORBIDDEN_IN_PRODUCTION` quando `environment === 'production'`.
   - Bloqueia sinais/identidades do Knight League Game em rotas oficiais e bloqueia escritas salvo `allowMockWrites: true`.
   - Rotula todo objeto retornado com `dataSource: 'MOCK_TEST'` após a validação Zod para impedir mistura silenciosa com dados oficiais.

3. **`RealCoreClient` (`mode: 'REAL_LOCKED'`, `dataSource: 'OFFICIAL_CORE'`)**
   - Estruturalmente pronto com interceptores de request/response, timeout (`AbortController`), injeção de `Authorization: Bearer` exclusivamente em memória e validação Zod.
   - Travado por padrão via `activationAuthorized: false` (lança `INTEGRATION_DISABLED`).
   - Quando destravado em testes controlados, ainda exige `integrationEnabled: true`, `baseUrl` com protocolo `https:`, `authAdapter.isConfigured() === true`, flags de leitura/escrita e sessão válida não expirada.

## 4. Os 11 Estados Padronizados de Comunicação

| Estado | Origem típica | Comportamento em `DataStatePanel` |
|---|---|---|
| `IDLE` | Consulta ainda não iniciada | Exibe aviso institucional "Aguardando documentação oficial" |
| `LOADING` | Requisição em andamento | `aria-busy="true"` + skeleton visual |
| `SUCCESS` | Payload válido e não vazio | Renderiza `children(data)` |
| `EMPTY` | Payload válido sem registros | Mensagem neutra (`role="status"`) |
| `UNAVAILABLE` | Integração desativada ou HTTP `429` | Aviso institucional "Aguardando documentação oficial" |
| `UNAUTHORIZED` | Sessão ausente/expirada ou HTTP `401` | Alerta (`role="alert"`), nunca mascarado como vazio |
| `FORBIDDEN` | HTTP `403` ou isolamento Game/Mock | Alerta (`role="alert"`), nunca mascarado como vazio |
| `VALIDATION_ERROR` | HTTP `400`/`404`/`409`/`413`/`422` | Alerta (`role="alert"`), não retryable |
| `SERVER_ERROR` | HTTP `>= 500` | Alerta (`role="alert"`), retryable |
| `NETWORK_ERROR` | Falha de rede ou timeout (`AbortError`) | Alerta (`role="alert"`), retryable |
| `CONTRACT_ERROR` | Divergência Zod / `CoreContractError` | Alerta (`role="alert"`), não retryable |

## 5. Preservação de Fronteiras

- Nenhuma alteração visual, tipográfica, cromática ou de navegação foi aplicada à interface reconstruída na Missão 02.7.
- A cópia textual do estado `awaiting-contract` (`IDLE` / `UNAVAILABLE`) foi preservada integralmente.
- O backend e as proteções de segurança da Missão 02.8-A não foram alterados.
