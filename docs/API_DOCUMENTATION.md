# Knight League Core — Documentação da API REST (`/api/v1`)

- **Especificação OpenAPI**: `docs/openapi.yaml` (OpenAPI `3.0.3`)
- **Matriz de rastreabilidade**: `docs/CONTRACT_MATRIX_C01_C16.md`
- **Modelo de armazenamento (SQLite)**: `docs/DATA_MODEL.md`
- **Base URL local padrão**: `http://localhost:3000/api/v1` (URL HTTPS oficial de produção: **PENDENTE DE DEFINIÇÃO**)
- **Formato**: `application/json` (limite de body: `1mb` via `express.json`)
- **Contagem real harmonizada**: **15 módulos Express**, **15 tags OpenAPI**, **43 caminhos** e **65 operações** (`29 GET`, `22 POST`, `13 PATCH`, `1 DELETE`) com **65 `operationId` únicos**.

> **Aviso de segurança e exposição**: nesta versão **não há autenticação (JWT/OAuth/API key), RBAC, CORS externo ou rate limiting**. A exposição pública e a conexão com clientes externos (como o Lovable) permanecem bloqueadas até a definição de segurança e infraestrutura oficial. Consulte `docs/SECURITY_INTEGRITY_REPORT.md` e a seção [Segurança e Ambiente](#segurança-e-ambiente).

---

## Convenções Globais

### Envelopes de Resposta
Nem todas as rotas utilizam `{ data }`. Os envelopes reais retornados pelo backend são:

| Envelope | Formato | Rotas |
| --- | --- | --- |
| **Lista** | `{ "data": [ ... ], "total": number }` | Todos os `GET` de coleção (exceto `game-isolation/records`) |
| **Item único / mutação** | `{ "data": { ... } }` | `GET` por identificador, `POST` (exceto `DELETE`) e `PATCH` |
| **Saúde (raiz)** | `{ service, schemaVersion, databaseEngine, status, timestamp, guards, counts }` | `GET /api/v1/health` |
| **Catálogo documental (raiz)** | `{ service, schemaVersion, summary, guarantees, tables, endpoints }` | `GET /api/v1/docs` |
| **Exclusão** | `{ "deleted": true }` | `DELETE /api/v1/modalities/:id/positions/:posId` |
| **Isolamento Game** | `{ policy, data, blockedAttempts }` | `GET /api/v1/game-isolation/records` |
| **Erro** | `{ "error": { "code": string, "message": string, "details"?: any } }` | Qualquer resposta `4xx` / `5xx` |

Exemplo de erro:
```json
{
  "error": {
    "code": "ENDPOINT_NOT_FOUND",
    "message": "Endpoint /api/v1/inexistente nao encontrado."
  }
}
```

### Códigos de Erro Comuns
- `400 VALIDATION_ERROR`: payload inválido segundo Zod (`details` lista `{ path, message }`) ou campo imutável enviado em schema `.strict()`.
- `400 INVALID_DRAFT_YEAR`: `:year` não é inteiro válido em `/draft/:year`.
- `400 PERSON_REQUIRED`: `POST /athletes` ou `POST /presidents/assign` sem `person_id` nem `person`.
- `403 GAME_SOURCE_BLOCKED` / `GAME_RESULT_OVERWRITE_FORBIDDEN`: origem declarada como Knight League Game em endpoint oficial.
- `403 AUDIT_LOG_IMMUTABLE`: tentativa de alterar/excluir trilha de auditoria (`entity_audit_log`).
- `404 ENDPOINT_NOT_FOUND`: rota inexistente em `/api/v1/*` (`server/app.ts`).
- `404 *_NOT_FOUND`: registro referenciado não encontrado (`MODALITY_NOT_FOUND`, `POSITION_NOT_FOUND`, `TEAM_NOT_FOUND`, `PERSON_NOT_FOUND`, `ATHLETE_NOT_FOUND`, `ROSTER_NOT_FOUND`, `ROSTER_ENTRY_NOT_FOUND`, `DRAFT_EVENT_NOT_FOUND`, `DRAFT_PICK_NOT_FOUND`, `SEASON_NOT_FOUND`, `COMPETITION_NOT_FOUND`, `STAGE_NOT_FOUND`, `GROUP_NOT_FOUND`, `MATCH_NOT_FOUND`, `RATING_DEFINITION_NOT_FOUND`, `STAT_DEFINITION_NOT_FOUND`, `RULE_VERSION_NOT_FOUND`, `SUPERSEDED_VERSION_NOT_FOUND`).
- `409 UNIQUE_CONSTRAINT` / `FOREIGN_KEY_CONSTRAINT` / `RULE_VERSION_LOCKED` / `ROSTER_LOCKED` / `DRAFT_PICK_LOCKED` / `ATHLETE_ALREADY_ROSTERED` / `ATHLETE_ALREADY_DRAFTED`.
- `422 CHECK_CONSTRAINT` / `POSITION_MODALITY_MISMATCH` / `MATCH_MODALITY_MISMATCH` / `STAGE_COMPETITION_MISMATCH` / `GROUP_STAGE_MISMATCH` / `INVALID_ROSTER_BOUNDS` / `ROSTER_FULL` / `GROUP_FULL` / `PARTICIPANT_INVALID` / `INVALID_SCALE` / `RATING_SCOPE_MISMATCH` / `RATING_OUT_OF_RANGE` / `STAT_VALUE_REQUIRED`.
- `500 INTERNAL_SERVER_ERROR`: erro não mapeado.

### Headers de Proteção e Auditoria
- `X-Actor`: opcional (até 80 chars, padrão `'api_client'`). **Apenas metadado declarativo** gravado em `entity_audit_log`; não é autenticado.
- `X-Source-System` / `X-Origin-System`: inspecionados nos endpoints oficiais de escrita de partidas, ratings e estatísticas. Valores contendo `KNIGHT_LEAGUE_GAME`, `GAME_ENGINE`, `GAME_SIMULATION`, `GAME_SANDBOX`, `KL_GAME` ou `GAME` são bloqueados com **HTTP 403** e registrados em `entity_audit_log` como `BLOCKED_GAME_WRITE`. Até existir autenticação entre serviços, esta guarda é **declarativa**.

### Comportamento de Campos Omitidos vs `null`
- Em operações `PATCH`, **campos omitidos (`undefined`) não são alterados** no registro existente.
- Em operações `POST`, campos opcionais omitidos assumem o valor padrão definido na rota/SQLite (ou `null` quando anuláveis).
- Campos marcados como `nullable: true` aceitam `null` explícito para limpar o valor.
- **Exceções conhecidas registradas (C16)**:
  - `POST/PATCH /competitions`: enviar `rule_version_id: ""` (string vazia) não é convertido para `null` antes do lookup de FK/regra; evite `""` e envie `null` ou omita o campo.
  - `POST /ratings-stats/*`: strings vazias em campos opcionais de referência (`modality_id`, `rule_version_id`, `season_id`, `match_id`) são tratadas como ausência em alguns handlers; prefira `null` ou omissão.
  - `PATCH /people/:id`: `person_code` é aceito pelo schema Zod mas **não é gravado** no `UPDATE` SQL atual.
  - `POST /ratings-stats/stats/records`: enviar `{ value_numeric: null, value_text: null }` pode contornar a checagem de `STAT_VALUE_REQUIRED` dependendo da implementação atual; envie ao menos um valor válido.
  - `POST /competitions` e `PATCH /competitions/:id`: `rule_version_id` busca apenas por `id` (diferente de `ratings-stats`, que aceita `id` ou `code`).
  - `seasons` e `competitions`: não há validação impedindo `start_date > end_date`.

### Enums Compartilhados (`server/lib/validators.ts`)
- `MatchFormat`: `CUSTOM_PENDING | TIME_BASED_GOALS | SETS_BASED | POINTS_RANKING | ROUNDS_BASED | MULTI_HEAT | HEAD_TO_HEAD_BOARD | OBJECTIVE_BASED`
- `RegulationStatus`: `PENDING | DRAFT | UNDER_REVIEW | APPROVED | LOCKED`
- `PositionRegulationStatus`: `PENDING | DRAFT | APPROVED`
- `EngineStatus`: `NOT_IMPLEMENTED | SPEC_PENDING`
- `RuleVersionStatus`: `PENDING | DRAFT | UNDER_REVIEW | ACTIVE | SUPERSEDED | ARCHIVED`
- `TeamStatus`: `ACTIVE | PENDING_SETUP | SUSPENDED | INACTIVE`
- `PersonStatus`: `ACTIVE | INACTIVE | ARCHIVED`
- `AthleteStatus`: `FREE_AGENT | CONTRACTED | DRAFT_PROSPECT | INACTIVE | RETIRED`
- `RosterStatus`: `DRAFT | SUBMITTED | APPROVED | LOCKED`
- `SquadRole`: `STARTER | RESERVE | CAPTAIN | WILDCARD | DEVELOPMENT | UNASSIGNED`
- `DraftEventStatus`: `PLANNED | ORDER_PENDING | ORDER_CONFIRMED | IN_PROGRESS | COMPLETED`
- `DraftPickStatus`: `OPEN | ASSIGNED | TRADED | LOCKED`
- `SeasonStatus`: `PLANNED | ACTIVE | ARCHIVED`
- `CompetitionFormat`: `PENDING_REGULATION | LEAGUE | GROUPS_AND_KNOCKOUT | KNOCKOUT | SWISS | CIRCUIT | CUSTOM_MULTI_STAGE`
- `CompetitionStatus`: `DRAFT | PENDING_REGULATION | SCHEDULED | IN_PROGRESS | COMPLETED | CANCELLED`
- `CompetitionDataOrigin`: `OFFICIAL_REGISTRY | IMPORTED_VERIFIED`
- `StageType`: `GROUP_STAGE | LEAGUE_PHASE | KNOCKOUT | SWISS | PLAY_IN | FINAL | HEAT_SERIES | CUSTOM_PENDING`
- `StageStatus`: `PLANNED | ACTIVE | COMPLETED | CANCELLED`
- `MatchStatus`: `SCHEDULED | LIVE | COMPLETED | POSTPONED | CANCELLED | AWARDED`
- `OfficialDataSource`: `OFFICIAL_MANUAL | OFFICIAL_IMPORT`
- `RatingScope`: `ATHLETE | TEAM`
- `RatingFormulaStatus`: `PENDING_DEFINITION | DRAFT | APPROVED`
- `RatingSnapshotSource`: `OFFICIAL_CALCULATION | MANUAL_APPROVED`
- `StatEntityScope`: `ATHLETE | TEAM | MATCH_PARTICIPANT` *(ver pendência C11)*
- `StatDataType`: `INTEGER | DECIMAL | DURATION_MS | PERCENTAGE | TEXT`
- `StatAggregationType`: `SUM | AVG | MAX | MIN | LAST | NONE`
- `StatMetricStatus`: `PENDING_DEFINITION | ACTIVE | DEPRECATED`
- `IsolationStatus`: `ISOLATED_NON_OFFICIAL | REVIEW_ARCHIVED`

---

## Flags (`boolean` vs `integer 0|1`)

A camada REST converte a maioria dos campos `INTEGER (0|1)` do SQLite para `boolean` JSON (`is_provisional`, `is_required`, `is_official`, `draft_eligible`, `is_active`, `is_current`, `was_traded`, `is_winner` anulável, `is_locked`, `official_match_mutated`, `deleted`, `is_athlete`, `is_current_president`).

**Exceções reais preservadas do SQLite (item `C07`)** — estes **3 sub-objetos aninhados** retornam `integer (0|1)` bruto em vez de `boolean`:
1. `GET /api/v1/people/:id` → `data.athlete_profile.draft_eligible`: `0 | 1`
2. `GET /api/v1/people/:id` → `data.presidencies[].is_current`: `0 | 1`
3. `GET /api/v1/athletes/:id` → `data.roster_history[].is_active`: `0 | 1`

Ao consumir esses 3 endpoints, clientes (como o Lovable) devem normalizar `Boolean(v)` até que uma missão futura padronize a serialização no backend.

## Campos JSON (`*_json`)

Os recursos formatados retornam **duplamente** a string `TEXT` bruta do SQLite (`*_json`) **e** a versão parseada (`object | null`):
- `modalities`: `match_format_schema_json` (`string | null`) + `match_format_schema` (`object | null`)
- `teams`: `metadata_json` + `metadata`
- `people`: `metadata_json` + `metadata`
- `competition_groups`: `standings_rule_json` + `standings_rule`
- `matches`: `result_payload_json` + `result_payload`
- `match_participants` (em `GET /matches`): `score_summary_json` + `score_summary`
- `game_simulation_records`: `payload_json` (**não anulável**, `string`) + `payload` (`object | null`)
- `rule_versions`: `rules_payload_json` + `rules_payload`
- `entity_audit_log` (em `GET /rules/audit-log`): `before_json` + `before`, `after_json` + `after`

**Exceção real (`C08`)**: em `GET /api/v1/game-isolation/records`, cada item de `blockedAttempts[]` retorna `before_json`, `after_json` e `after` parseado — **não retorna `before` parseado**.

## Datas (Civis vs ISO-8601 vs Timezone)

- **Datas civis (`YYYY-MM-DD`)**: `birth_date`, `term_start` (default `new Date().toISOString().slice(0, 10)`), `term_end`.
- **Instantes UTC ISO-8601 (`toISOString()`)**: `created_at`, `updated_at`, `joined_at`, `left_at`, `recorded_at`, `received_at`, `health.timestamp`.
- **Validador `optionalDate`** (usado em `start_date`, `end_date`, `scheduled_date`, `scheduled_at`, `effective_from`, `effective_to`, `term_start`, `birth_date`): aceita `YYYY-MM-DD` ou ISO-8601 com ou sem offset (`Z` / `±HH:MM`). **O backend não normaliza offsets para UTC** (`C09`).

---

## Catálogo Completo dos 15 Módulos (43 caminhos / 65 operações)

### 1. Saúde (`server/modules/health.ts` — 1 operação)

| `operationId` | Método | Caminho | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `getHealth` | `GET` | `/api/v1/health` | `200` `HealthResponse` (raiz: `{ service, schemaVersion, databaseEngine, status, timestamp, guards, counts }`) | — |

### 2. Documentação (`server/modules/docs.ts` — 1 operação)

| `operationId` | Método | Caminho | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `getApiDocs` | `GET` | `/api/v1/docs` | `200` `DocsCatalogResponse` (raiz: `{ service, schemaVersion, summary, guarantees, tables (24), endpoints (65) }`) | — |

### 3. Modalidades (`server/modules/modalities.ts` — 7 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listModalities` | `GET` | `/api/v1/modalities` | `?regulation_status` | `200` `{ data: ModalityListItem[], total }` | — |
| `getModality` | `GET` | `/api/v1/modalities/:id` | `:id` (`id` ou `code`) | `200` `{ data: ModalityDetail }` | `404 MODALITY_NOT_FOUND` |
| `updateModality` | `PATCH` | `/api/v1/modalities/:id` | `{ name?, category?, description?, match_format_type?, match_format_schema?, roster_min_size?, roster_max_size?, regulation_status?, active_rule_version_id?, is_provisional? }` | `200` `{ data: Modality }` | `400`, `404`, `409`, `422 INVALID_ROSTER_BOUNDS` |
| `listModalityPositions` | `GET` | `/api/v1/modalities/:id/positions` | `:id` (`id` ou `code`) | `200` `{ data: ModalityPosition[], total }` | `404 MODALITY_NOT_FOUND` |
| `createModalityPosition` | `POST` | `/api/v1/modalities/:id/positions` | `{ code (req 1..30), name (req 2..100), abbreviation (req 1..12), slot_order? (1..99), is_required?, regulation_status?, description? }` | `201` `{ data: ModalityPosition }` | `400`, `404`, `409 UNIQUE_CONSTRAINT` |
| `updateModalityPosition` | `PATCH` | `/api/v1/modalities/:id/positions/:posId` | Parcial de `CreatePositionRequest` | `200` `{ data: ModalityPosition }` | `400`, `404 POSITION_NOT_FOUND`, `409` |
| `deleteModalityPosition` | `DELETE` | `/api/v1/modalities/:id/positions/:posId` | — | `200` `{ deleted: true }` | `404 POSITION_NOT_FOUND`, `409 FOREIGN_KEY_CONSTRAINT` |

### 4. Equipes (`server/modules/teams.ts` — 6 operações)

> Cores, logos e identidade visual oficial das 48 equipes não estão definidos no schema (`PENDENTE DE DEFINIÇÃO`, item `C15`).

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listTeams` | `GET` | `/api/v1/teams` | `?search`, `?status` | `200` `{ data: TeamListItem[], total }` | — |
| `createTeam` | `POST` | `/api/v1/teams` | `{ code (req 2..20), name (req 2..120), short_name (req 2..16), city?, country?, founded_year? (1900..2100), status?, is_official?, is_provisional?, notes?, metadata? }` | `201` `{ data: Team }` | `400`, `409 UNIQUE_CONSTRAINT` |
| `getTeam` | `GET` | `/api/v1/teams/:id` | `:id` (`id`, `code` ou `slug`) | `200` `{ data: TeamDetail }` *(obs.: `presidents[]` omite `person_code`)* | `404 TEAM_NOT_FOUND` |
| `updateTeam` | `PATCH` | `/api/v1/teams/:id` | Parcial de `CreateTeamRequest` | `200` `{ data: Team }` | `400`, `404`, `409` |
| `listTeamPresidents` | `GET` | `/api/v1/teams/:id/presidents` | `:id` (`id`, `code` ou `slug`) | `200` `{ data: TeamPresidentWithPerson[], total }` *(inclui `person_code`)* | `404 TEAM_NOT_FOUND` |
| `listTeamRosters` | `GET` | `/api/v1/teams/:id/rosters` | `:id` (`id`, `code` ou `slug`) | `200` `{ data: TeamRosterSummary[], total }` | `404 TEAM_NOT_FOUND` |

### 5. Pessoas (`server/modules/people.ts` — 4 operações)

> **PII (`C14`)**: endpoints `/people` retornam `document_code` e `birth_date` sem autenticação/RBAC. A política oficial de audiência e privacidade está `PENDENTE DE DEFINIÇÃO`.

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listPeople` | `GET` | `/api/v1/people` | `?search` | `200` `{ data: PersonListItem[], total }` | — |
| `createPerson` | `POST` | `/api/v1/people` | `{ person_code?, full_name (req 2..160), display_name?, birth_date?, nationality?, document_code?, status?, is_provisional?, metadata? }` | `201` `{ data: Person }` | `400`, `409 UNIQUE_CONSTRAINT` |
| `getPerson` | `GET` | `/api/v1/people/:id` | `:id` (`id` ou `person_code`) | `200` `{ data: PersonDetail }` *(exceção `0|1` em `athlete_profile.draft_eligible` e `presidencies[].is_current`)* | `404 PERSON_NOT_FOUND` |
| `updatePerson` | `PATCH` | `/api/v1/people/:id` | Parcial de `CreatePersonRequest` *(obs.: `person_code` é aceito pelo Zod mas não é gravado no UPDATE SQL)* | `200` `{ data: Person }` | `400`, `404`, `409` |

### 6. Atletas (`server/modules/athletes.ts` — 4 operações)

> Os retornos de `/athletes` **omitem** `document_code`, mas incluem `birth_date`.

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listAthletes` | `GET` | `/api/v1/athletes` | `?search`, `?status`, `?draft_eligible` (`true`\|`1`) | `200` `{ data: AthleteListItem[], total }` | — |
| `createAthlete` | `POST` | `/api/v1/athletes` | `{ person_id?, person?: { full_name (req), display_name?, birth_date?, nationality?, document_code? }, athlete_code?, status?, draft_eligible?, draft_year?, dominant_hand_or_side?, bio_notes? }` *(exige `person_id` ou `person`)* | `201` `{ data: Athlete }` | `400 PERSON_REQUIRED`, `404 PERSON_NOT_FOUND`, `409` |
| `getAthlete` | `GET` | `/api/v1/athletes/:id` | `:id` (`id` ou `athlete_code`) | `200` `{ data: AthleteDetail }` *(exceção `0|1` em `roster_history[].is_active`)* | `404 ATHLETE_NOT_FOUND` |
| `updateAthlete` | `PATCH` | `/api/v1/athletes/:id` | `{ status?, draft_eligible?, draft_year?, dominant_hand_or_side?, bio_notes? }` | `200` `{ data: Athlete }` | `400`, `404 ATHLETE_NOT_FOUND` |

### 7. Elencos (`server/modules/rosters.ts` — 6 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listRosters` | `GET` | `/api/v1/rosters` | `?team_id`, `?modality_id`, `?season_id` | `200` `{ data: RosterListItem[], total }` | — |
| `createRoster` | `POST` | `/api/v1/rosters` | `{ team_id (req), modality_id (req), season_id (req), name?, status?, min_athletes?, max_athletes?, notes? }` | `201` `{ data: Roster }` | `400`, `404`, `409 UNIQUE_CONSTRAINT`, `422 INVALID_ROSTER_BOUNDS` |
| `getRoster` | `GET` | `/api/v1/rosters/:id` | `:id` (`id` ou `code`) | `200` `{ data: RosterDetail }` | `404 ROSTER_NOT_FOUND` |
| `updateRoster` | `PATCH` | `/api/v1/rosters/:id` | `{ name?, status?, min_athletes?, max_athletes?, notes? }` | `200` `{ data: Roster }` | `400`, `404`, `422 INVALID_ROSTER_BOUNDS` |
| `addRosterEntry` | `POST` | `/api/v1/rosters/:id/entries` | `{ athlete_id (req), primary_position_id?, secondary_position_id?, jersey_number? (0..999), squad_role?, notes? }` | `201` `{ data: RosterEntry }` | `400`, `404`, `409 ROSTER_LOCKED \| ATHLETE_ALREADY_ROSTERED`, `422 POSITION_MODALITY_MISMATCH \| ROSTER_FULL` |
| `updateRosterEntry` | `PATCH` | `/api/v1/rosters/:id/entries/:entryId` | `{ primary_position_id?, secondary_position_id?, jersey_number?, squad_role?, is_active?, notes? }` *(na reativação repete checagem de conflito ativo e `max_athletes`, limpa `left_at` e sincroniza `athletes.status`)* | `200` `{ data: RosterEntry }` | `400`, `404 ROSTER_ENTRY_NOT_FOUND`, `409 ROSTER_LOCKED \| ATHLETE_ALREADY_ROSTERED`, `422 POSITION_MODALITY_MISMATCH \| ROSTER_FULL` |

### 8. Presidentes (`server/modules/presidents.ts` — 2 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listPresidents` | `GET` | `/api/v1/presidents` | `?current` (`true`\|`false`; `'false'` inclui histórico) | `200` `{ data: PresidentListItem[], total }` | — |
| `assignPresident` | `POST` | `/api/v1/presidents/assign` | `{ team_id (req), person_id?, person?: { full_name (req), display_name?, nationality? }, role_title?, term_start?, notes? }` *(encerra mandato anterior preservando histórico)* | `201` `{ data: PresidentAssignedItem }` | `400 PERSON_REQUIRED`, `404 TEAM_NOT_FOUND \| PERSON_NOT_FOUND` |

### 9. Draft (`server/modules/draft.ts` — 6 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listDraftEvents` | `GET` | `/api/v1/draft/events` | — | `200` `{ data: DraftEventListItem[], total }` | — |
| `getDraftByYear` | `GET` | `/api/v1/draft/:year` | `:year` (int), `?round` (int) | `200` `{ data: { event, picks: DraftPickEnriched[], total_picks } }` | `400 INVALID_DRAFT_YEAR`, `404 DRAFT_EVENT_NOT_FOUND` |
| `updateDraftEvent` | `PATCH` | `/api/v1/draft/:year` | `{ name?, status?, rounds_count? (1..20), scheduled_date?, notes? }` | `200` `{ data: DraftEvent }` | `400`, `404 DRAFT_EVENT_NOT_FOUND` |
| `createDraftPick` | `POST` | `/api/v1/draft/:year/picks` | `{ round_number (req), pick_in_round (req), overall_pick (req), original_team_id (req), current_team_id?, notes? }` | `201` `{ data: DraftPick }` | `400`, `404`, `409 UNIQUE_CONSTRAINT` |
| `swapDraftPicks` | `POST` | `/api/v1/draft/:year/swap` | `{ pick_a_id (req), pick_b_id (req), reason? }` *(troca `current_team_id` mantendo `original_team_id`; **não** altera `status` para `'TRADED'` — C16)* | `200` `{ data: { pickA, pickB } }` | `400`, `404` |
| `updateDraftPick` | `PATCH` | `/api/v1/draft/picks/:pickId` | `{ current_team_id?, selected_athlete_id?, status?, notes? }` *(promove para `ASSIGNED` ou `TRADED` se `status` omitido)* | `200` `{ data: DraftPickUpdated }` | `400`, `404`, `409 DRAFT_PICK_LOCKED \| ATHLETE_ALREADY_DRAFTED` |

### 10. Temporadas (`server/modules/seasons.ts` — 3 operações)

| `operationId` | Método | Caminho | Entrada | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listSeasons` | `GET` | `/api/v1/seasons` | — | `200` `{ data: SeasonListItem[], total }` | — |
| `createSeason` | `POST` | `/api/v1/seasons` | `{ code (req), name (req), year (req 2024..2100), status?, start_date?, end_date?, notes? }` | `201` `{ data: Season }` | `400`, `409 UNIQUE_CONSTRAINT` |
| `updateSeason` | `PATCH` | `/api/v1/seasons/:id` | `.strict()`: `{ name?, status?, start_date?, end_date?, notes? }` (`code` e `year` imutáveis; rejeitados com `400`) | `200` `{ data: Season }` | `400 VALIDATION_ERROR`, `404 SEASON_NOT_FOUND` |

### 11. Competições, Fases e Grupos (`server/modules/competitions.ts` — 7 operações)

> Associação às identidades **QUALIFIER**, **MAJOR** e **THE CROWN** (`C12`) e critérios de classificação, desempate e progressão de chaveamento (`C13`) estão **PENDENTES DE DEFINIÇÃO**.

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listCompetitions` | `GET` | `/api/v1/competitions` | `?modality_id`, `?season_id` | `200` `{ data: CompetitionListItem[], total }` | — |
| `createCompetition` | `POST` | `/api/v1/competitions` | `{ code (req), name (req), modality_id (req), season_id (req), rule_version_id?, format_type?, status?, description?, start_date?, end_date? }` | `201` `{ data: Competition }` (`data_origin: 'OFFICIAL_REGISTRY'`) | `400`, `404`, `409` |
| `getCompetition` | `GET` | `/api/v1/competitions/:id` | `:id` (`id` ou `code`) | `200` `{ data: CompetitionDetail }` | `404 COMPETITION_NOT_FOUND` |
| `updateCompetition` | `PATCH` | `/api/v1/competitions/:id` | `.strict()`: `{ name?, rule_version_id?, format_type?, status?, description?, start_date?, end_date? }` (`code`, `modality_id`, `season_id` imutáveis) | `200` `{ data: Competition }` | `400 VALIDATION_ERROR`, `404`, `409` |
| `createCompetitionStage` | `POST` | `/api/v1/competitions/:id/stages` | `{ stage_order (req 1..30), name (req), stage_type?, status?, rules_notes? }` | `201` `{ data: CompetitionStage }` | `400`, `404`, `409 UNIQUE_CONSTRAINT` |
| `createCompetitionGroup` | `POST` | `/api/v1/competitions/stages/:stageId/groups` | `{ code (req), name (req), max_teams? (2..64), standings_rule? }` | `201` `{ data: CompetitionGroup }` | `400`, `404 STAGE_NOT_FOUND`, `409` |
| `addTeamToGroup` | `POST` | `/api/v1/competitions/groups/:groupId/teams` | `{ team_id (req), seed? (1..128) }` | `201` `{ data: GroupTeam }` | `400`, `404`, `409`, `422 GROUP_FULL` |

### 12. Partidas Oficiais (`server/modules/matches.ts` — 4 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listMatches` | `GET` | `/api/v1/matches` | `?competition_id`, `?modality_id`, `?status` | `200` `{ data: MatchListItem[], total }` | — |
| `createMatch` | `POST` | `/api/v1/matches` | `{ match_code?, competition_id (req), stage_id (req), group_id?, modality_id?, rule_version_id?, round_label?, venue?, scheduled_at?, match_format_type?, notes?, participants? }` | `201` `{ data: MatchRecord }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `409`, `422` |
| `recordMatchOfficialResult` | `POST` | `/api/v1/matches/:id/result` | `{ status? ('COMPLETED'|'AWARDED'), result_payload (req), official_winner_team_id?, data_source?, notes?, participants_updates? }` | `200` `{ data: MatchRecord }` | `400`, `403 GAME_RESULT_OVERWRITE_FORBIDDEN`, `404` |
| `updateMatchStatus` | `PATCH` | `/api/v1/matches/:id/status` | `{ status (req MatchStatus), notes? }` | `200` `{ data: MatchRecord }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404` |

### 13. Isolamento Knight League Game (`server/modules/game-isolation.ts` — 2 operações)

| `operationId` | Método | Caminho | Entrada | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listGameIsolationRecords` | `GET` | `/api/v1/game-isolation/records` | — | `200` `{ policy, data (lim. 100), blockedAttempts (lim. 50; sem before parseado) }` | — |
| `submitGameIsolationRecord` | `POST` | `/api/v1/game-isolation/records` | `{ external_match_ref (req), linked_official_match_id?, modality_id (req), payload (req), notes? }` | `201` `{ data: GameSandboxCreated }` (`official_match_mutated: false`) | `400`, `404` |

### 14. Ratings e Estatísticas (`server/modules/ratings-stats.ts` — 8 operações)

> **Pendência `C11`**: `stat_metric_definitions.entity_scope` aceita `MATCH_PARTICIPANT`, mas `stat_records.entity_type` aceita apenas `ATHLETE | TEAM` (e o backend não valida `entity_scope` nem FK polimórfica de `entity_id`).

| `operationId` | Método | Caminho | Entrada | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listRatingDefinitions` | `GET` | `/api/v1/ratings-stats/ratings/definitions` | — | `200` `{ data: RatingDefinitionListItem[], total }` | — |
| `createRatingDefinition` | `POST` | `/api/v1/ratings-stats/ratings/definitions` | `{ code (req), name (req), modality_id? (id\|code), scope (req), scale_min?, scale_max?, formula_status?, rule_version_id? (id\|code), description? }` | `201` `{ data: RatingDefinition }` | `400`, `404`, `409`, `422 INVALID_SCALE` |
| `listRatingSnapshots` | `GET` | `/api/v1/ratings-stats/ratings/snapshots` | — *(últimos 200, sem paginação)* | `200` `{ data: RatingSnapshotListItem[], total }` | — |
| `createRatingSnapshot` | `POST` | `/api/v1/ratings-stats/ratings/snapshots` | `{ definition_id (req), entity_type (req), entity_id (req), season_id? (id\|code), modality_id? (id\|code), value?, confidence_note?, source? }` | `201` `{ data: RatingSnapshot }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `422` |
| `listStatDefinitions` | `GET` | `/api/v1/ratings-stats/stats/definitions` | — | `200` `{ data: StatDefinitionListItem[], total }` | — |
| `createStatDefinition` | `POST` | `/api/v1/ratings-stats/stats/definitions` | `{ code (req), name (req), modality_id (req, id\|code), entity_scope (req), unit (req), data_type?, aggregation_type?, status?, description? }` | `201` `{ data: StatDefinition }` | `400`, `404`, `409` |
| `listStatRecords` | `GET` | `/api/v1/ratings-stats/stats/records` | — *(últimos 200, sem paginação)* | `200` `{ data: StatRecordListItem[], total }` | — |
| `createStatRecord` | `POST` | `/api/v1/ratings-stats/stats/records` | `{ metric_definition_id (req), match_id? (id\|match_code), season_id? (id\|code), entity_type (req 'ATHLETE'\|'TEAM'), entity_id (req), value_numeric?, value_text?, data_source? }` | `201` `{ data: StatRecord }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `422 STAT_VALUE_REQUIRED` |

### 15. Regras Versionadas e Auditoria (`server/modules/rules.ts` — 4 operações)

| `operationId` | Método | Caminho | Entrada / Query | Resposta | Erros |
| --- | --- | --- | --- | --- | --- |
| `listRuleVersions` | `GET` | `/api/v1/rules` | `?modality_id` | `200` `{ data: RuleVersionListItem[], total }` | — |
| `createRuleVersion` | `POST` | `/api/v1/rules` | `{ code (req), modality_id?, competition_id?, version_tag (req), title (req), summary?, status?, effective_from?, effective_to?, rules_payload?, supersedes_version_id? }` *(se `status='ACTIVE'`, grava `is_locked=1`)* | `201` `{ data: RuleVersion }` | `400`, `404 SUPERSEDED_VERSION_NOT_FOUND`, `409` |
| `updateRuleVersion` | `PATCH` | `/api/v1/rules/:id` | `{ title?, version_tag?, summary?, status?, effective_from?, effective_to?, rules_payload?, lock? }` *(trigger bloqueia campos estruturais se `is_locked=1`)* | `200` `{ data: RuleVersion }` | `400`, `404`, `409 RULE_VERSION_LOCKED` |
| `listAuditLog` | `GET` | `/api/v1/rules/audit-log` | `?entity_type`, `?action`, `?limit` (`1..300`, padrão `80`, sem cursor) | `200` `{ data: AuditLogEntry[], total }` | — |

---

## Exemplos Oficiais (alinhados ao comportamento real)

### `GET /api/v1/health` (`200`)
```json
{
  "service": "Knight League Core API",
  "schemaVersion": "1.0.0",
  "databaseEngine": "SQLite (WAL + FK ON)",
  "status": "ok",
  "timestamp": "2026-12-24T12:00:00.000Z",
  "guards": {
    "simulationEnginesImplemented": false,
    "gameResultsCanOverwriteOfficial": false,
    "pendingRegulationsLocked": false,
    "blockedGameWriteAttempts": 0
  },
  "counts": {
    "modalities": 12,
    "pendingModalities": 12,
    "teams": 48,
    "assignedPresidents": 0,
    "people": 0,
    "athletes": 0,
    "rosters": 0,
    "rosterEntries": 0,
    "seasons": 1,
    "draftEvents": 1,
    "draftPicks": 48,
    "competitions": 0,
    "competitionStages": 0,
    "competitionGroups": 0,
    "matches": 0,
    "gameSandboxRecords": 0,
    "ratingDefinitions": 0,
    "ratingSnapshots": 0,
    "statMetricDefinitions": 0,
    "statRecords": 0,
    "ruleVersions": 1,
    "auditLogs": 5
  }
}
```

### `DELETE /api/v1/modalities/:id/positions/:posId` (`200`)
```json
{ "deleted": true }
```

### `POST /api/v1/matches` com header `X-Source-System: KNIGHT_LEAGUE_GAME` (`403`)
```json
{
  "error": {
    "code": "GAME_SOURCE_BLOCKED",
    "message": "Gravacao bloqueada: resultados do Knight League Game nao podem alterar dados oficiais."
  }
}
```

---

## Pontos de Negócio Pendentes

Todos os itens abaixo estão marcados como **`PENDENTE DE DEFINIÇÃO`** e **não** foram inventados no contrato:
1. **Identidades de competição (`C12`)**: associação oficial de competições às categorias **QUALIFIER**, **MAJOR** e **THE CROWN**.
2. **Classificação e chaveamentos (`C13`)**: critérios de pontuação, desempate, progressão de chaves e schemas de `standings_rule`.
3. **Escopo `MATCH_PARTICIPANT` (`C11`)**: compatibilização entre `stat_metric_definitions.entity_scope` e `stat_records.entity_type` (além da validação polimórfica de `entity_id`).
4. **Privacidade / dados pessoais (`C14`)**: política de audiência e mascaramento para `people.document_code`, `people.birth_date` e `full_name`.
5. **Identidade visual das 48 equipes (`C15`)**: cores oficiais, logos, brasões e campos visuais não existem no schema atual.
6. **Paginação**: `ratings/snapshots` e `stats/records` retornam até 200 itens sem cursor/offset; `rules/audit-log` retorna até 300 itens sem cursor; `game-isolation/records` retorna até 100 registros e 50 bloqueios.

## Segurança e Ambiente

As decisões abaixo são **pré-requisitos obrigatórios** antes de qualquer exposição pública ou integração produtiva com o Lovable:
- **URL HTTPS oficial** de produção (`servers[0]` aponta apenas para `http://localhost:3000/api/v1`).
- **Autenticação e RBAC** (quem pode ler PII, quem pode escrever resultados oficiais, credencial de serviço para `Knight League Game`).
- **Política CORS** para origens autorizadas.
- **Rate limiting** e limites de paginação/consulta.
- **Segurança de headers** e proteção de infraestrutura/backups SQLite.
- **Auditoria de segurança formal** antes da abertura de tráfego externo.
