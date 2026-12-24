# Relatório de Testes de Integração e Regressão (Missão 02.8-B)

> **Ambiente de execução:** Container local (`node --no-warnings --import tsx --test`), SQLite em memória (`:memory:`), zero chamadas de rede externas e zero dependências adicionais.

## 1. Resultado Consolidado

| Suíte | Suites internas | Testes | Aprovados | Falhas | Ignorados | Duração |
|---|---:|---:|---:|---:|---:|---:|
| `tests/core.test.ts` | 1 | 12 | 12 | 0 | 0 | 2303.9 ms |
| `tests/contract.test.ts` | 2 | 5 | 5 | 0 | 0 | 1285.6 ms |
| `tests/security.test.ts` | 2 | 8 | 8 | 0 | 0 | 1016.5 ms |
| `tests/frontend.test.ts` | 0 | 8 | 8 | 0 | 0 | 975.9 ms |
| `tests/integration.test.ts` | 5 | 15 | 15 | 0 | 0 | 2562.9 ms |
| **TOTAL** | **10** | **48** | **48** | **0** | **0** | — |

## 2. Verificação de Tipagem e Build

| Verificação | Resultado |
|---|---|
| `tsc --noEmit` (`lint_applet`) | **OK** (`Linting completed successfully`) |
| `npm run build` (`compile_applet`) | **OK** (`Build succeeded - the applet is compiled`) |

## 3. Cobertura de `tests/integration.test.ts` (15 Testes / 5 Suítes)

1. **Adaptadores de Cliente e Travas Estruturais (3 testes)**
   - `defaultCoreClient` é `DISABLED`, `dataSource: null`, `CORE_INTEGRATION_CONFIG` congelado e travado; 0 chamadas `fetch`.
   - `RealCoreClient` bloqueado com `activationAuthorized: false`, rejeita `http:`, `baseUrl: null`, `authAdapter` não configurado, `READ_DISABLED` e `WRITE_DISABLED` (0 chamadas `fetch`).
   - `MockCoreClient` proibido em `production`, exige `allowMockMode: true`, rotula respostas com `dataSource: "MOCK_TEST"` e bloqueia escritas por padrão.

2. **Contratos Zod e Delta 02.6 vs 02.8-A (2 testes)**
   - Valida os **17 serviços GET** em `src/core/services.ts` com fixtures aderentes, preservando exceções C07 (`0|1` em `people.get` e `athletes.get`).
   - Rejeita payload divergente com `CoreContractError` mapeado para `CONTRACT_ERROR` (nunca `EMPTY`). Valida delta `CoreHealthMinimalSchema` (02.8-A) vs `CoreHealthSchema` (02.6).

3. **Adaptador de Autenticação em Memória e Erros HTTP (2 testes)**
   - `UnconfiguredClientAuthAdapter` (`PROVIDER_UNCONFIGURED`, token `null`) e `createInMemoryClientAuthAdapter` (`UNAUTHENTICATED`, `AUTHENTICATED`, `EXPIRED`, `PROVIDER_ERROR`), sem acesso a `localStorage` ou `sessionStorage` no código-fonte.
   - `RealCoreClient` mapeia sessão ausente (`401 TOKEN_MISSING`), expirada (`401 SESSION_EXPIRED`) e erro do provedor (`503 AUTH_PROVIDER_ERROR`) com 0 chamadas `fetch`.

4. **6 Cenários Obrigatórios de Isolamento (Campeonato ↔ Knight League Game) (6 testes)**
   - **Cenário 1:** Sinal `X-Source-System: KNIGHT_LEAGUE_GAME` em rota oficial bloqueado (cliente e servidor `403`).
   - **Cenário 2:** Cabeçalho forjado `OFFICIAL_MANUAL` com identidade `KNIGHT_LEAGUE_GAME` bloqueado (cliente e servidor `403`).
   - **Cenário 3:** Campo `data_source: 'OFFICIAL_MANUAL'` combinado com `source_system: 'KNIGHT_LEAGUE_GAME'` no payload bloqueado (`403`).
   - **Cenário 4:** `assertOfficialDataSource` rejeita `dataSource: 'MOCK_TEST'` em contexto oficial.
   - **Cenário 5:** Mistura de dado oficial e sintético bloqueada via rotulagem explícita `MOCK_TEST` + `assertOfficialDataSource`.
   - **Cenário 6:** Identidade/permissão `game_service` bloqueada em `/competitions` (`403`) e mantida isolada em `/game-isolation/records` (`200`).

5. **Renderização dos 11 Estados Padronizados e Telemetria (2 testes)**
   - `DataStatePanel` (`renderToStaticMarkup`) validado para `IDLE`, `LOADING` (`aria-busy="true"`), `SUCCESS`, `EMPTY`, `UNAVAILABLE`, `UNAUTHORIZED` (`role="alert"`), `FORBIDDEN` (`role="alert"`), `VALIDATION_ERROR`, `SERVER_ERROR`, `NETWORK_ERROR` e `CONTRACT_ERROR`, garantindo que erros nunca renderizem como vazio.
   - `sanitizeTechnicalMetadata`, `sanitizePathForLog` e `createBufferedEventLogger` redigem `authorization`, `token`, `password`, `document_code`, strings `Bearer ` e query strings.

## 4. Incidentes Encontrados e Corrigidos Durante a Execução
1. **Tipagem em `src/league/components/LeaguePage.tsx`:** `tsc --noEmit` detectou que `status === 'SUCCESS'` com `data === undefined` não era estreitado antes de indexar `INTEGRATION_MESSAGES`. Corrigido tratando `SUCCESS` sem payload como `EMPTY`.
2. **Assinatura em `tests/integration.test.ts`:** `createApp(db, options)` exige `securityConfig: { ... }` (incluindo `forceHttpsRedirect`, não `enforceHttps`). Corrigido no teste; reexecução passou 15/15.
3. **Verificação estática de Web Storage em `tests/integration.test.ts`:** o comentário explicativo em `src/core/authAdapter.ts` continha `sessionStorage.`. Teste ajustado para remover comentários antes de validar ausência de `localStorage`/`sessionStorage` no código executável.

## 5. Limitações de Teste Reconhecidas
- Não há navegador headless disponível no container; a renderização dos 11 estados foi verificada via SSR (`renderToStaticMarkup`), não via E2E visual em browser real.
- A integração HTTP real contra um servidor HTTPS externo permanece intencionalmente não executada.
