# Matriz de Contratos — Frontend ↔ Knight League Core (Missão 02.8-B)

> **Base de comparação:** `docs/openapi.yaml` (Missão 02.6: **43 paths**, **65 operações** — 29 GET, 22 POST, 13 PATCH, 1 DELETE), regras de segurança/RBAC de `server/security/rbac.ts` (Missão 02.8-A) e camada `src/core/services.ts` (Missão 02.8-B).
>
> Nenhum contrato da Missão 02.6 foi alterado automaticamente e nenhum endpoint, campo ou enum foi inventado.

## 1. Resumo Quantitativo

| Categoria | Quantidade | Situação |
|---|---:|---|
| Total de operações OpenAPI (`docs/openapi.yaml`) | **65** | 29 GET, 22 POST, 13 PATCH, 1 DELETE |
| Operações GET mapeadas com DTO + Zod em `src/core/services.ts` | **17** | 15 oficiais/públicas institucionais, 1 restrita PII (`GET /people/{id}`), 1 sandbox Game (`GET /game-isolation/records`) |
| Operações GET do Core ainda não consumidas pelo frontend | **12** | Mantidas apenas no Core (`docs`, `positions`, `teams/:id/presidents`, `teams/:id/rosters`, `people` list, `rosters/:id`, `presidents`, `draft/events`, `competitions/:id`, `ratings/snapshots`, `stats/records`, `rules/audit-log`) |
| Operações de escrita do Core (`POST`/`PATCH`/`DELETE`) | **36** | Intencionalmente bloqueadas no frontend (`writeOperationsEnabled: false`) |
| Necessidades institucionais sem contrato oficial fechado | **5 grupos** | Marcados como `PENDING_OFFICIAL_CONTRACT` |

## 2. Delta Documental Relevante (Missão 02.6 vs Missão 02.8-A)

| Operação | Missão 02.6 (`docs/openapi.yaml`) | Missão 02.8-A (`server/app.ts` / `rbac.ts`) | Status na 02.8-B |
|---|---|---|---|
| `GET /health` (`getHealth`) | `HealthResponse` completo (`service`, `schemaVersion`, `databaseEngine`, `status`, `timestamp`, `guards`, `counts`) | Público/sem token: payload mínimo `{ service, status, timestamp }`; completo exige `official:read` | `CONTRACT_DELTA` — ambos schemas existem (`CoreHealthMinimalSchema` e `CoreHealthSchema`); `services.health.get()` valida `CoreHealthSchema` (modo autenticado). Harmonização formal pendente antes da ativação. |

## 3. Operações Mapeadas em `src/core/services.ts` (17 Métodos GET)

| # | Serviço Frontend | Método & Path | `operationId` | Permissão 02.8-A | Validação Zod | Observações / Pendências |
|---:|---|---|---|---|---|---|
| 1 | `health.get` | `GET /health` | `getHealth` | Mínimo público / `official:read` completo | `CoreHealthSchema` | Delta 02.6 vs 02.8-A acima |
| 2 | `modalities.list` | `GET /modalities` | `listModalities` | `official:read` | `CoreModalitySchema` (list) | Regulamentos pendentes permanecem travados |
| 3 | `modalities.get` | `GET /modalities/{id}` | `getModality` | `official:read` | `CoreModalitySchema` (item) | Sem alteração |
| 4 | `teams.list` | `GET /teams` | `listTeams` | `official:read` | `CoreTeamSchema` (list) | C15 pendente (cores/logos oficiais das 48 equipes) |
| 5 | `teams.get` | `GET /teams/{id}` | `getTeam` | `official:read` | `CoreTeamSchema` (item) | C15 pendente |
| 6 | `people.get` | `GET /people/{id}` | `getPerson` | `official:people:pii:read` | `CorePersonDetailSchema` (item) | **Restrito (C14)** — contém `document_code`/`birth_date`; **C07**: `athlete_profile.draft_eligible` e `presidencies[].is_current` retornam `0\|1` |
| 7 | `athletes.list` | `GET /athletes` | `listAthletes` | `official:read` | `CoreAthleteListItemSchema` (list) | C14 pendente (política de exibição de `birth_date`/`full_name`) |
| 8 | `athletes.get` | `GET /athletes/{id}` | `getAthlete` | `official:read` | `CoreAthleteDetailSchema` (item) | **C07**: `roster_history[].is_active` retorna `0\|1` |
| 9 | `rosters.list` | `GET /rosters` | `listRosters` | `official:read` | `CoreRosterListItemSchema` (list) | Sem alteração |
| 10 | `draft.getByYear` | `GET /draft/{year}` | `getDraftByYear` | `official:read` | `CoreDraftByYearSchema` (item) | Suporta `year=2027` e query `round` |
| 11 | `seasons.list` | `GET /seasons` | `listSeasons` | `official:read` | `CoreSeasonListItemSchema` (list) | Sem alteração |
| 12 | `competitions.list` | `GET /competitions` | `listCompetitions` | `official:read` | `CoreCompetitionListItemSchema` (list) | C12 pendente (vínculo `QUALIFIER`/`MAJOR`/`THE CROWN`) |
| 13 | `matches.list` | `GET /matches` | `listMatches` | `official:read` | `CoreMatchListItemSchema` (list) | C09 pendente (normalização de timezone em `scheduled_at`) |
| 14 | `ratingsStats.listRatingDefinitions` | `GET /ratings-stats/ratings/definitions` | `listRatingDefinitions` | `official:read` | `CoreRatingDefinitionListItemSchema` (list) | Fórmulas oficiais `PENDING_DEFINITION` |
| 15 | `ratingsStats.listStatDefinitions` | `GET /ratings-stats/stats/definitions` | `listStatDefinitions` | `official:read` | `CoreStatDefinitionListItemSchema` (list) | **C11**: `entity_scope` aceita `MATCH_PARTICIPANT`, mas `stat_records.entity_type` aceita apenas `ATHLETE\|TEAM` |
| 16 | `rules.list` | `GET /rules` | `listRuleVersions` | `official:read` | `CoreRuleVersionListItemSchema` (list) | C08 pendente (`*_json` + objeto parseado) |
| 17 | `gameIsolation.list` | `GET /game-isolation/records` | `listGameIsolationRecords` | `game:sandbox:read` | `CoreGameIsolationResponseSchema` | Sandbox isolado do Game; **C08**: `blockedAttempts[]` sem `before` parseado |

## 4. Necessidades do Frontend sem Contrato Oficial Fechado (`PENDING_OFFICIAL_CONTRACT`)

| Rota / Área do Frontend | Dependência Pendente | Classificação |
|---|---|---|
| `/competicoes/qualifier`, `/competicoes/major`, `/competicoes/the-crown` | Vínculo oficial entre as três identidades competitivas e registros de `competitions` (**C12**) | `PENDING_OFFICIAL_CONTRACT` |
| `/rankings` | Endpoint oficial de standings/classificação, pontuação e critérios de desempate (**C13**) | `PENDING_OFFICIAL_CONTRACT` |
| `/calendarios` (eventos não-partida) | Contrato para eventos institucionais fora de `matches` | `PENDING_OFFICIAL_CONTRACT` |
| `/equipes`, `/equipes/:id` (identidade visual) | Cores e logotipos oficiais das 48 equipes (**C15**) | `PENDING_OFFICIAL_CONTRACT` |
| `/atletas`, `/atletas/:id`, `/people/:id` | Política de acesso público/mascaramento de PII (**C14**) | `PENDING_OFFICIAL_CONTRACT` |
| `/estatisticas` | Divergência `MATCH_PARTICIPANT` em `stat_metric_definitions` vs `stat_records` (**C11**) | `PENDING_OFFICIAL_CONTRACT` |

## 5. Operações do Core Não Consumidas pelo Frontend Atual

- **12 GETs internos/complementares:** `getApiDocs` (`/docs`), `listModalityPositions` (`/modalities/{id}/positions`), `listTeamPresidents` (`/teams/{id}/presidents`), `listTeamRosters` (`/teams/{id}/rosters`), `listPeople` (`/people` — `official:people:pii:read`), `getRoster` (`/rosters/{id}`), `listPresidents` (`/presidents`), `listDraftEvents` (`/draft/events`), `getCompetition` (`/competitions/{id}`), `listRatingSnapshots` (`/ratings-stats/ratings/snapshots`), `listStatRecords` (`/ratings-stats/stats/records`), `listAuditLog` (`/rules/audit-log` — `official:audit:read`).
- **36 escritas (`POST`/`PATCH`/`DELETE`):** todas permanecem fora do frontend institucional e exigiriam `official:write`, `official:results:write`, `official:rules:manage`, `official:people:pii:write` ou `game:sandbox:write` (nunca misturadas).

## 6. Pendências Documentais Mantidas Intactas

`C07` (flags `0|1` em 3 sub-objetos), `C08` (duplicidade `*_json` e ausência de `blockedAttempts[].before`), `C09` (timezone), `C11` (`MATCH_PARTICIPANT`), `C12` (`QUALIFIER`/`MAJOR`/`THE CROWN`), `C13` (Rankings/standings), `C14` (PII), `C15` (cores/logos das 48 equipes) e `C16` (divergências residuais de validação).
