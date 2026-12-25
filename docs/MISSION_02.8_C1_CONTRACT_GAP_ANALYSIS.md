# Análise de Lacunas Contratuais — Missão 02.8-C.1

> **Referências inspecionadas:** `docs/openapi.yaml` (43 paths / 65 operações), `docs/CONTRACT_MATRIX_C01_C16.md`, `src/core/dto.ts`, `src/core/validators.ts`, `src/core/services.ts`, `src/core/states.ts`, `src/league/components/LeaguePage.tsx` e módulos em `server/modules/`.  
> **Legenda de classificação obrigatória:**
> 1. **Resolvido e comprovado**
> 2. **Pendente de implementação técnica**
> 3. **Pendente de contrato oficial (`PENDING_OFFICIAL_CONTRACT`)**
> 4. **Pendente de decisão institucional**
> 5. **Pendente de validação externa**

---

## 1. Matriz de Classificação — C07 a C16

| Item | Situação real encontrada no código | Classificação | Observações |
|---|---|---|---|
| **C07** | 3 sub-objetos ainda retornam `0\|1` bruto do SQLite: `GET /people/:id` (`athlete_profile.draft_eligible`, `presidencies[].is_current`) e `GET /athletes/:id` (`roster_history[].is_active`). Schemas Zod do frontend aceitam `0\|1` explicitamente. | **2. Pendente de implementação técnica** + **4. Decisão institucional** | Decidir se mantém `0\|1` documentado na v1 ou converte para `boolean` em `people.ts`/`athletes.ts`. |
| **C08** | DTOs mantêm serialização dupla `*_json` + objeto parseado, e `GET /game-isolation/records` (`server/modules/game-isolation.ts:58–61`) omite `before` parseado em `blockedAttempts[]`. | **2. Pendente de implementação técnica** + **4. Decisão institucional** | Definir remoção/deprecação de `*_json` na v2 e inclusão segura de `before` (respeitando M-04). |
| **C09** | `optionalDate` (`server/lib/validators.ts:84–89`) aceita `YYYY-MM-DD`, ISO UTC e offset opcional sem normalização de timezone. | **3. Pendente de contrato oficial** + **4. Decisão institucional** | Falta política oficial de timezone (`PENDING_OFFICIAL_CONTRACT`). |
| **C11** | `stat_metric_definitions.entity_scope` aceita `MATCH_PARTICIPANT`, mas `stat_records.entity_type` aceita apenas `ATHLETE \| TEAM` (e não valida referência polimórfica de `entity_id`). | **3. Pendente de contrato oficial** (`PENDING_OFFICIAL_CONTRACT`) + **2. Implementação técnica** | Aguardar definição se estatística por participante de partida é suportada antes de alterar schema/backend. |
| **C12** | Não há enum, coluna ou tabela ligando `competitions` às identidades oficiais **QUALIFIER**, **MAJOR** e **THE CROWN**. | **3. Pendente de contrato oficial** (`PENDING_OFFICIAL_CONTRACT`) | Depende do regulamento oficial das competições. |
| **C13** | `standings_rule_json` permanece livre; não existe endpoint oficial de standings/rankings nem critérios de desempate/progressão. | **3. Pendente de contrato oficial** (`PENDING_OFFICIAL_CONTRACT`) | Depende do regulamento oficial por modalidade. |
| **C14** | `/people` exige `official:people:pii:read`/`write`, mas `/athletes` expõe `full_name`, `birth_date`, `nationality` sob `official:read` e permite criação inline de `people` (com `document_code`) sob `official:write`; `/rules/audit-log` expõe `before`/`after` brutos; sanitizadores não redigem `full_name`/`birth_date`/`email`/`phone`. | **4. Pendente de decisão institucional** (LGPD/audiência) + **2. Implementação técnica** (fechar bypass A-01, M-05 e sanitização A-02) | Não inventar política LGPD; corrigir controles técnicos e confirmar campos públicos permitidos. |
| **C15** | Cores, logotipos e identidade visual oficial das 48 equipes não existem no Core nem no contrato. | **3. Pendente de contrato oficial** (`PENDING_OFFICIAL_CONTRACT`) | Aguarda manual de identidade visual oficial das 48 equipes. |
| **C16** | Divergências residuais F2–F10 seguem abertas: ex. `UpdatePersonSchema` aceita `person_code`, mas `UPDATE people` em `server/modules/people.ts:171–176` não persiste; `swap` não altera `status` para `TRADED`; `start_date > end_date` não bloqueado; paginação ausente em 4 listagens; além de hardening externo (IdP, HTTPS, `ALLOWED_ORIGINS`). | **2. Pendente de implementação técnica** + **5. Pendente de validação externa** | Separar correções de validação backend das pendências de infraestrutura/IdP. |

---

## 2. Escopo Adicional Auditado

| Item | Situação real encontrada | Classificação |
|---|---|---|
| Eventos não-partida em `/calendarios` | Não existe entidade/endpoint no Core além de `matches` e `seasons`/`draft_events`. | **3. Pendente de contrato oficial** (`PENDING_OFFICIAL_CONTRACT`) |
| Harmonização de `GET /health` | Divergência ativa entre schema mínimo público (02.8-A) e schema completo autenticado (02.6); `health.get()` exige apenas o completo; `pendingRegulationsLocked: false` no servidor vs `true` nos fixtures de teste. | **2. Pendente de implementação técnica** + **3. Pendente de contrato oficial** (formalizar no OpenAPI 02.6) |
| 12 operações `GET` não consumidas pelo frontend | `getApiDocs` (`/docs`), `listModalityPositions` (`/modalities/{id}/positions`), `listTeamPresidents` (`/teams/{id}/presidents`), `listTeamRosters` (`/teams/{id}/rosters`), `listPeople` (`/people`), `getRoster` (`/rosters/{id}`), `listPresidents` (`/presidents`), `listDraftEvents` (`/draft/events`), `getCompetition` (`/competitions/{id}`), `listRatingSnapshots` (`/ratings-stats/ratings/snapshots`), `listStatRecords` (`/ratings-stats/stats/records`), `listAuditLog` (`/rules/audit-log`). | **4. Pendente de decisão institucional** (escopo de consumo do portal) — nenhuma inventada |
| 36 operações de escrita (`22 POST`, `13 PATCH`, `1 DELETE`) | Intencionalmente bloqueadas no frontend (`writeOperationsEnabled: false`). Exigem `official:write`, `official:results:write`, `official:rules:manage`, `official:people:pii:write` ou `game:sandbox:write`. | **4. Pendente de decisão institucional** + **5. Pendente de validação externa** (IdP/RBAC) |
| IdP real, `issuer`, `audience`, chaves assimétricas, `roleBindings`, domínio HTTPS, `ALLOWED_ORIGINS` | Ainda não fornecidos; código mantém estado seguro negando por padrão. | **5. Pendente de validação externa** |

---

## 3. Diagnóstico Específico — Estados de Comunicação e HTTP 429

### Confirmação no Código Real
- **`src/core/states.ts:138–145`:**
  ```ts
  if (err.status === 429) {
    return {
      status: 'UNAVAILABLE',
      code: err.code,
      message: 'Muitas solicitações em sequência. Aguarde antes de tentar novamente.',
      retryable: true,
    };
  }
  ```
- **Sonda executada com `CoreApiError(429, 'RATE_LIMIT_EXCEEDED', ...)`:**
  - `mapErrorToIntegrationState` retornou `status: "UNAVAILABLE"`, `retryable: true`.
  - `renderToStaticMarkup(<DataStatePanel integrationState={mapped429} />)` exibiu:
    **`"Aguardando documentação oficial"`** (porque `LeaguePage.tsx:38–49` trata `IDLE` e `UNAVAILABLE` com o mesmo bloco institucional, ignorando `integrationState.message` e `retryable`).
- **`Retry-After`:**
  - O backend **emite** `Retry-After` (`server/security/http.ts:177`), mas:
    - `CoreApiError` (`src/core/integrationConfig.ts:41–53`) **não** possui campo `retryAfterSeconds`.
    - `RealCoreClient` (`src/core/clients.ts:436–450`) e `createCoreHttpClient` (`src/core/httpClient.ts:67–78`) **descartam** `res.headers.get('Retry-After')`.

### Proposta de Separação para a Missão 02.8-C.2 (não aplicada nesta etapa)
Distinguir explicitamente 5 condições sem mascarar erro operacional como ausência de documentação:

1. **Integração desativada:** `DISABLED` ou `UNAVAILABLE` com `code === 'INTEGRATION_DISABLED'` → mantém aviso `"Aguardando documentação oficial"` (comportamento institucional atual).
2. **Serviço indisponível:** HTTP `503` (ou `UNAVAILABLE` com `code !== 'INTEGRATION_DISABLED'`) → exibe `integrationState.message` e `role="alert"` (retryable).
3. **Limite de requisições excedido:** novo estado `RATE_LIMITED` (HTTP `429`) → exibe mensagem de rate limit + contagem/orientação baseada em `Retry-After` (em segundos ou HTTP-date) e botão de nova tentativa respeitando o intervalo.
4. **Erro de rede:** `NETWORK_ERROR` (`TypeError`, `AbortError`, timeout) → alerta retryable.
5. **Erro interno do servidor:** `SERVER_ERROR` (HTTP `500`/`502`/`504`) → alerta retryable.

---

## 4. Diagnóstico Específico — Endpoint `GET /health`

### Comportamento Real
- **Sem autenticação ou sem `official:read`** (`server/modules/health.ts:12–19`):
  ```json
  { "service": "Knight League Core API", "status": "ok", "timestamp": "..." }
  ```
- **Com `official:read`** (`server/modules/health.ts:42–78`):
  Retorna payload completo com `schemaVersion`, `databaseEngine`, `guards` e `counts`.
- **Inconsistência comprovada na sonda:**
  - `CoreHealthMinimalSchema.safeParse(minimalPublic).success === true`
  - `CoreHealthSchema.safeParse(minimalPublic).success === false`
  - `src/core/services.ts:56` valida exclusivamente `CoreHealthSchema`, logo **`health.get()` interpretará a resposta pública mínima como `CONTRACT_ERROR`**.
- **Divergência factual adicional:** `server/modules/health.ts:51` retorna `pendingRegulationsLocked: false`, enquanto `tests/frontend.test.ts:156` e `tests/integration.test.ts:95` usam fixture com `pendingRegulationsLocked: true` (a regra Zod aceita qualquer booleano).

### Solução Compatível Proposta (sem expor dados internos nem inventar campos)
- Manter a resposta pública mínima intacta (nenhum campo interno exposto).
- Definir schema de união `CoreHealthResponseSchema = z.union([CoreHealthSchema, CoreHealthMinimalSchema])` (ou separar explicitamente `health.getPublic()` vs `health.getDetailed()`), atualizando `docs/openapi.yaml` para documentar as duas variantes `200` do `getHealth`.
- Revisar nos fixtures de teste o valor real de `pendingRegulationsLocked` (ou confirmar institucionalmente se a flag deveria refletir trava real das modalidades `PENDING`).
