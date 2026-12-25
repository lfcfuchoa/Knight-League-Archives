# Correções Recomendadas para a Missão 02.8-C.2 — Missão 02.8-C.1

> **Nota:** Nenhuma das correções abaixo foi aplicada nesta missão diagnóstica. O planejamento separa correções técnicas autônomas de decisões institucionais/externas.

---

## 1. Prioridade Alta (Segurança e LGPD)

| ID | Correção recomendada | Arquivos | Risco de regressão / Dependência |
|---|---|---|---|
| **FIX-01 (A-02)** | Expandir `SENSITIVE_KEY_PATTERN` (`server/security/sanitize.ts`) e `REDACT_PATTERN` (`src/core/telemetry.ts`) para cobrir `full_name`, `birth_date`, `email`, `phone`, `cpf`, `rg`, `address`, `nationality`, `passwd`, `private_key` (avaliar escopo de auditoria institucional antes de ocultar `full_name` se exigido por negócio). Redigir `Bearer <token>` em **qualquer posição** da string, URLs com query string dentro de strings livres e `event.code` no logger em buffer. Tratar instâncias `Error` extraindo apenas `name` (nunca `stack` bruto). Sanitizar também `actor` e `reason` em `recordAuditLog`. Adicionar testes com dados fictícios cobrindo objetos aninhados, arrays, mensagens de erro, URLs e headers. | `server/security/sanitize.ts`, `server/lib/audit.ts`, `src/core/telemetry.ts`, `tests/security.test.ts`, `tests/integration.test.ts` | Baixo para credenciais; confirmar institucionalmente quais campos de nome podem aparecer no log interno de auditoria. |
| **FIX-02 (A-01)** | Proteger criação inline de `people` em `POST /athletes` exigindo `official:people:pii:write` quando `body.person` for informado (ou desabilitar criação inline sem essa permissão). Em `GET /athletes` e `GET /athletes/:id`, omitir ou mascarar `birth_date`/`full_name`/`nationality` quando o chamador não possuir `official:people:pii:read` (ou exigir `official:people:pii:read`). | `server/modules/athletes.ts`, `server/security/rbac.ts`, `tests/security.test.ts` | **Médio** — depende da decisão institucional de **C14** sobre campos públicos de atletas. |

## 2. Prioridade Média (Contratos, Disponibilidade e Hardening)

| ID | Correção recomendada | Arquivos | Risco de regressão / Dependência |
|---|---|---|---|
| **FIX-03 (M-01)** | Adicionar estado `RATE_LIMITED` em `IntegrationStatus` (ou distinguir explicitamente `UNAVAILABLE` de `INTEGRATION_DISABLED` em `DataStatePanel`). Adicionar `retryAfterSeconds?: number` em `CoreApiError` e extrair `res.headers.get('Retry-After')` (segundos numéricos ou HTTP-date) em `RealCoreClient` e `createCoreHttpClient`. Garantir que HTTP `429` nunca renderize `"Aguardando documentação oficial"` e que HTTP `503` exiba indisponibilidade real (retryable). | `src/core/states.ts`, `src/core/integrationConfig.ts`, `src/core/clients.ts`, `src/core/httpClient.ts`, `src/league/components/LeaguePage.tsx`, `tests/integration.test.ts` | **Médio** — atualizar exaustividade de `switch` em `toLegacyQueryState` e asserções de `tests/integration.test.ts`. |
| **FIX-04 (M-02)** | Permitir que `health.get` aceite resposta mínima pública e completa autenticada via união Zod (`CoreHealthResponseSchema = z.union([CoreHealthSchema, CoreHealthMinimalSchema])`) ou separar `health.getPublic()` e `health.getDetailed()`, sem expor dados internos sem permissão. Harmonizar `docs/openapi.yaml` e confirmar o significado real de `pendingRegulationsLocked: false` em `server/modules/health.ts`. | `src/core/services.ts`, `src/core/validators.ts`, `docs/openapi.yaml`, `tests/frontend.test.ts`, `tests/integration.test.ts` | Baixo. |
| **FIX-05 (M-03)** | Aplicar rate limit em duas etapas: (1) pré-autenticação por IP (proteção contra floods) e (2) pós-autenticação por `sub:${req.auth.subject}` para tráfego autenticado. Adicionar limite máximo de entradas nos `Map`s (`maxBuckets`) com descarte do mais antigo/expirado. | `server/app.ts`, `server/security/http.ts`, `tests/security.test.ts` | Baixo (preservar testes existentes de 429). |
| **FIX-06 (M-04)** | Em `GET /game-isolation/records`, projetar apenas campos seguros em `blockedAttempts[]` (ex.: `id`, `entity_type`, `entity_id`, `action`, `reason`, `created_at`) sem retornar `ip`, `origin` ou `actor` de operadores oficiais ao escopo `game:sandbox:read`. | `server/modules/game-isolation.ts`, `docs/openapi.yaml`, `tests/security.test.ts` | Baixo (validar compatibilidade com `CoreGameIsolationResponseSchema` e `C08`). |
| **FIX-07 (M-05)** | Em `GET /rules/audit-log`, mascarar/omitir `before`/`after` de entidades `person`/`athlete` caso o chamador não possua `official:people:pii:read` (ou aplicar sanitização LGPD de `FIX-01`). | `server/modules/rules.ts`, `server/security/rbac.ts` | Baixo. |
| **FIX-08 (M-06)** | Tornar `issuer` e `audience` obrigatórios em `JwtHs256AuthProvider` em ambiente `production` (ou lançar erro explícito na construção). Validar `iat` se presente e exigir `typ === 'JWT'`. Restringir `principal.permissions` a uma allowlist configurável ou depender exclusivamente de `roleBindings` do servidor. Planejar verificador assimétrico (RS256/ES256/JWKS) assim que o IdP oficial for escolhido. | `server/security/auth.ts`, `server/security/rbac.ts`, `tests/security.test.ts` | **Médio** — exige manter compatibilidade com `tests/_authHelper.ts` e aguardar definição do IdP oficial. |
| **FIX-09 (M-07)** | Em `RealCoreClient`, remover qualquer chave `authorization` (case-insensitive) de `req.headers` antes de injetar `Authorization: Bearer ...`. Normalizar caminhos (rejeitar `..` ou segmentos relativos) antes de `isOfficialDomainPath`. | `src/core/clients.ts`, `tests/integration.test.ts` | Baixo. |

## 3. Prioridade Baixa (Defesa em Profundidade e Higiene)

| ID | Correção recomendada | Arquivos |
|---|---|---|
| **FIX-10 (B-01)** | Emitir `Content-Security-Policy` para rotas HTML/SPA permitindo explicitamente `'self'` e origens de fontes (`https://fonts.googleapis.com`, `https://fonts.gstatic.com`) ou hospedar fontes localmente. | `server/security/http.ts`, `server/app.ts` |
| **FIX-11 (B-02)** | Em `useCoreQuery.ts`, propagar `dataSource` vindo do cliente/resposta em vez de fixar `'OFFICIAL_CORE'`. | `src/core/useCoreQuery.ts` |
| **FIX-12 (B-03)** | Em `server.ts`, registrar apenas `err instanceof Error ? err.name : 'UnknownError'` no `console.error` de falha de inicialização (sem stack/mensagem sensível). | `server.ts` |
| **FIX-13 (B-04)** | Inspecionar recursivamente (com limite de profundidade) chaves declarativas de origem no body em `isKnightLeagueGameSource` e checar `KL_GAME` por `includes`. | `server/lib/validators.ts` |

## 4. Itens que NÃO Devem Ser Implementados Sem Definição Oficial
- Regras competitivas, vínculos **QUALIFIER / MAJOR / THE CROWN** (`C12`) e rankings/desempate (`C13`).
- `MATCH_PARTICIPANT` em `stat_records` (`C11`) e eventos não-partida em `/calendarios`.
- Cores/logos das 48 equipes (`C15`) e política de timezone (`C09`).
- Provedor oficial de identidade (IdP), `issuer`, `audience`, chaves, `roleBindings`, `baseUrl` HTTPS e `ALLOWED_ORIGINS`.
- Ativação de `integrationEnabled`, `readOperationsEnabled`, `writeOperationsEnabled` ou `allowGameWritesToOfficialDomains`.
