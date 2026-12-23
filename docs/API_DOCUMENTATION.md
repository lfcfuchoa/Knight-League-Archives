# Knight League Core — Documentação da API REST (`/api/v1`)

Base URL local padrão: `http://localhost:3000/api/v1`
Formato: `application/json` (limite de body: `1mb` via `express.json`).
Total de endpoints **efetivamente implementados**: **65 endpoints** distribuídos em **15 módulos**.

> **Autenticação e Autorização (estado atual)**: nesta versão inicial, **não há autenticação (JWT/OAuth/API key) nem RBAC**. Todos os endpoints estão abertos localmente. O header opcional `X-Actor` (até 80 chars, padrão `'api_client'`) é apenas metadado informativo gravado em `entity_audit_log`. Consulte `docs/SECURITY_INTEGRITY_REPORT.md` antes de expor publicamente.

## Convenções Globais

### Envelopes de Resposta
- **Lista**: `{ "data": [ ... ], "total": number }`
- **Item único / mutação**: `{ "data": { ... } }`
- **Erro**:
```json
{
  "error": {
    "code": "CODIGO_SEMANTICO",
    "message": "Descrição legível em português.",
    "details": "..."
  }
}
```

### Códigos de Erro Comuns
- `400 VALIDATION_ERROR`: payload inválido segundo Zod (`details` lista `{ path, message }`).
- `400 ENDPOINT_NOT_FOUND`: rota inexistente em `/api/v1/*`.
- `403 GAME_SOURCE_BLOCKED` / `GAME_RESULT_OVERWRITE_FORBIDDEN`: origem identificada como Knight League Game em endpoint oficial.
- `403 AUDIT_LOG_IMMUTABLE`: tentativa de alterar/excluir trilha de auditoria.
- `404 *_NOT_FOUND`: registro referenciado não encontrado.
- `409 UNIQUE_CONSTRAINT` / `FOREIGN_KEY_CONSTRAINT` / `RULE_VERSION_LOCKED` / `ROSTER_LOCKED` / `DRAFT_PICK_LOCKED` / `ATHLETE_ALREADY_ROSTERED` / `ATHLETE_ALREADY_DRAFTED`.
- `422 CHECK_CONSTRAINT` / `POSITION_MODALITY_MISMATCH` / `MATCH_MODALITY_MISMATCH` / `STAGE_COMPETITION_MISMATCH` / `GROUP_STAGE_MISMATCH` / `INVALID_ROSTER_BOUNDS` / `ROSTER_FULL` / `GROUP_FULL` / `PARTICIPANT_INVALID` / `INVALID_SCALE` / `RATING_SCOPE_MISMATCH` / `RATING_OUT_OF_RANGE` / `STAT_VALUE_REQUIRED`.
- `500 INTERNAL_SERVER_ERROR`: erro não mapeado.

### Headers de Proteção e Auditoria
- `X-Actor`: opcional; identifica o ator no log de auditoria.
- `X-Source-System` / `X-Origin-System`: inspecionados nos endpoints oficiais de partidas, ratings e estatísticas. Valores contendo `KNIGHT_LEAGUE_GAME`, `GAME_ENGINE`, `GAME_SIMULATION`, `GAME_SANDBOX`, `KL_GAME` ou `GAME` são bloqueados com **HTTP 403**.

### Enums Compartilhados (`server/lib/validators.ts`)
- `MatchFormat`: `CUSTOM_PENDING | TIME_BASED_GOALS | SETS_BASED | POINTS_RANKING | ROUNDS_BASED | MULTI_HEAT | HEAD_TO_HEAD_BOARD | OBJECTIVE_BASED`
- `RegulationStatus`: `PENDING | DRAFT | UNDER_REVIEW | APPROVED | LOCKED`
- `RuleVersionStatus`: `PENDING | DRAFT | UNDER_REVIEW | ACTIVE | SUPERSEDED | ARCHIVED`
- `TeamStatus`: `ACTIVE | PENDING_SETUP | SUSPENDED | INACTIVE`
- `AthleteStatus`: `FREE_AGENT | CONTRACTED | DRAFT_PROSPECT | INACTIVE | RETIRED`
- `SquadRole`: `STARTER | RESERVE | CAPTAIN | WILDCARD | DEVELOPMENT | UNASSIGNED`
- `CompetitionFormat`: `PENDING_REGULATION | LEAGUE | GROUPS_AND_KNOCKOUT | KNOCKOUT | SWISS | CIRCUIT | CUSTOM_MULTI_STAGE`
- `StageType`: `GROUP_STAGE | LEAGUE_PHASE | KNOCKOUT | SWISS | PLAY_IN | FINAL | HEAT_SERIES | CUSTOM_PENDING`
- `MatchStatus`: `SCHEDULED | LIVE | COMPLETED | POSTPONED | CANCELLED | AWARDED`
- Datas opcionais (`optionalDate`): ISO-8601 (`YYYY-MM-DD` ou timestamp completo).

---

## 1. Saúde e Documentação (2 endpoints)

| Método | Caminho | Finalidade | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/health` | Estado do serviço, versão do schema, flags de proteção (`guards`) e contagens reais (`counts`) de todas as entidades | `200` `{ service, schemaVersion, databaseEngine, status, timestamp, guards, counts }` | `500` |
| `GET` | `/api/v1/docs` | Retorna `DATA_MODEL_DOCS` estruturado em JSON (resumo, garantias, 24 tabelas de domínio e catálogo resumido de rotas) | `200` JSON | `500` |

> **Observação de auditoria**: o array `endpoints` dentro de `GET /api/v1/docs` (`server/modules/docs.ts`) lista 34 rotas principais como resumo; este documento e `docs/openapi.yaml` listam todos os **65 endpoints** realmente montados.

---

## 2. Modalidades (`/api/v1/modalities` — 7 endpoints)

### `GET /api/v1/modalities`
- **Finalidade**: lista as 12 modalidades ordenadas por `display_order`, com `positions_count`, `rosters_count`, `competitions_count`.
- **Query params**: `regulation_status` (opcional).
- **Resposta**: `200` `{ data: Modality[], total }`.

### `GET /api/v1/modalities/:id`
- **Path param**: `:id` (aceita `id` ou `code`, ex.: `mod-01` ou `MOD-01`).
- **Resposta**: `200` `{ data: Modality & { positions: ModalityPosition[] } }`.
- **Erros**: `404 MODALITY_NOT_FOUND`.

### `PATCH /api/v1/modalities/:id`
- **Body**: `{ name?, category?, description?, match_format_type?, match_format_schema?, roster_min_size?, roster_max_size?, regulation_status?, active_rule_version_id?, is_provisional? }`.
- **Resposta**: `200` `{ data: Modality }`.
- **Erros**: `400`, `404 MODALITY_NOT_FOUND`, `404 RULE_VERSION_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`, `422 INVALID_ROSTER_BOUNDS`.

### `GET /api/v1/modalities/:id/positions`
- **Resposta**: `200` `{ data: ModalityPosition[], total }`.
- **Erros**: `404 MODALITY_NOT_FOUND`.

### `POST /api/v1/modalities/:id/positions`
- **Body**: `{ code (req, 1..30), name (req, 2..100), abbreviation (req, 1..12), slot_order? (1..99), is_required?, regulation_status? ('PENDING'|'DRAFT'|'APPROVED'), description? }`.
- **Resposta**: `201` `{ data: ModalityPosition }`.
- **Erros**: `400`, `404 MODALITY_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/modalities/:id/positions/:posId`
- **Body**: parcial de criação de posição.
- **Resposta**: `200` `{ data: ModalityPosition }`.
- **Erros**: `400`, `404 POSITION_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `DELETE /api/v1/modalities/:id/positions/:posId`
- **Resposta**: `200` `{ deleted: true }`.
- **Erros**: `404 POSITION_NOT_FOUND`, `409 FOREIGN_KEY_CONSTRAINT` (se referenciada em `roster_entries`).

---

## 3. Equipes (`/api/v1/teams` — 6 endpoints)

### `GET /api/v1/teams`
- **Query params**: `search` (busca em `name`, `code`, `short_name`, `city`), `status`.
- **Resposta**: `200` `{ data: Team[] (com president_person_id, president_name, president_role_title, rosters_count), total }`.

### `GET /api/v1/teams/:id`
- **Path param**: aceita `id`, `code` ou `slug`.
- **Resposta**: `200` `{ data: Team & { presidents, rosters, draft_picks } }`.
- **Erros**: `404 TEAM_NOT_FOUND`.

### `POST /api/v1/teams`
- **Body**: `{ code (req, 2..20), name (req, 2..120), short_name (req, 2..16), city?, country?, founded_year? (1900..2100), status?, is_official?, is_provisional?, notes?, metadata? }`.
- **Resposta**: `201` `{ data: Team }`.
- **Erros**: `400`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/teams/:id`
- **Body**: parcial de criação.
- **Resposta**: `200` `{ data: Team }`.
- **Erros**: `400`, `404 TEAM_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `GET /api/v1/teams/:id/presidents`
- **Resposta**: `200` `{ data: PresidentRecord[], total }` (ordenado por `is_current DESC, term_start DESC`).
- **Erros**: `404 TEAM_NOT_FOUND`.

### `GET /api/v1/teams/:id/rosters`
- **Resposta**: `200` `{ data: Roster[], total }`.
- **Erros**: `404 TEAM_NOT_FOUND`.

---

## 4. Pessoas (`/api/v1/people` — 4 endpoints)

### `GET /api/v1/people`
- **Query params**: `search` (busca em `full_name`, `display_name`, `person_code`).
- **Resposta**: `200` `{ data: Person[] (com flags is_athlete e is_current_president), total }`.

### `GET /api/v1/people/:id`
- **Path param**: `id` ou `person_code`.
- **Resposta**: `200` `{ data: Person & { athlete_profile, presidencies } }`.
- **Erros**: `404 PERSON_NOT_FOUND`.

### `POST /api/v1/people`
- **Body**: `{ person_code?, full_name (req, 2..160), display_name?, birth_date?, nationality?, document_code?, status? ('ACTIVE'|'INACTIVE'|'ARCHIVED'), is_provisional?, metadata? }`.
- **Resposta**: `201` `{ data: Person }`.
- **Erros**: `400`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/people/:id`
- **Body**: parcial de criação.
- **Resposta**: `200` `{ data: Person }`.
- **Erros**: `400`, `404 PERSON_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

---

## 5. Atletas (`/api/v1/athletes` — 4 endpoints)

### `GET /api/v1/athletes`
- **Query params**: `search`, `status`, `draft_eligible` (`true` ou `1`).
- **Resposta**: `200` `{ data: Athlete[] (com active_rosters_count), total }`.

### `GET /api/v1/athletes/:id`
- **Path param**: `id` ou `athlete_code`.
- **Resposta**: `200` `{ data: Athlete & { roster_history, rating_snapshots } }`.
- **Erros**: `404 ATHLETE_NOT_FOUND`.

### `POST /api/v1/athletes`
- **Body**: `{ person_id?, person?: { full_name (req), display_name?, birth_date?, nationality?, document_code? }, athlete_code?, status?, draft_eligible?, draft_year?, dominant_hand_or_side?, bio_notes? }`.
- **Regra**: exige `person_id` **ou** `person` (criado atomicamente na mesma transação).
- **Resposta**: `201` `{ data: Athlete }`.
- **Erros**: `400 PERSON_REQUIRED`, `404 PERSON_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/athletes/:id`
- **Body**: `{ status?, draft_eligible?, draft_year?, dominant_hand_or_side?, bio_notes? }`.
- **Resposta**: `200` `{ data: Athlete }`.
- **Erros**: `400`, `404 ATHLETE_NOT_FOUND`.

---

## 6. Elencos (`/api/v1/rosters` — 6 endpoints)

### `GET /api/v1/rosters`
- **Query params**: `team_id`, `modality_id`, `season_id`.
- **Resposta**: `200` `{ data: Roster[] (com active_athletes_count), total }`.

### `GET /api/v1/rosters/:id`
- **Path param**: `id` ou `code`.
- **Resposta**: `200` `{ data: Roster & { entries: RosterEntry[] } }`.
- **Erros**: `404 ROSTER_NOT_FOUND`.

### `POST /api/v1/rosters`
- **Body**: `{ team_id (req), modality_id (req), season_id (req), name?, status? ('DRAFT'|'SUBMITTED'|'APPROVED'|'LOCKED'), min_athletes?, max_athletes?, notes? }`.
- **Resposta**: `201` `{ data: Roster }`.
- **Erros**: `400`, `404 TEAM_NOT_FOUND | MODALITY_NOT_FOUND | SEASON_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`, `422 INVALID_ROSTER_BOUNDS`.

### `PATCH /api/v1/rosters/:id`
- **Body**: `{ name?, status?, min_athletes?, max_athletes?, notes? }`.
- **Resposta**: `200` `{ data: Roster }`.
- **Erros**: `400`, `404 ROSTER_NOT_FOUND`, `422 INVALID_ROSTER_BOUNDS`.

### `POST /api/v1/rosters/:id/entries`
- **Body**: `{ athlete_id (req), primary_position_id?, secondary_position_id?, jersey_number? (0..999), squad_role?, notes? }`.
- **Regras**:
  - Bloqueia se `roster.status === 'LOCKED'`.
  - Bloqueia atleta já ativo em outro elenco da mesma `modality_id` + `season_id`.
  - Valida `max_athletes` quando definido.
  - Trigger valida `primary_position_id` e aplicação valida `secondary_position_id` na mesma modalidade.
  - Atualiza automaticamente atleta `FREE_AGENT`/`DRAFT_PROSPECT` para `CONTRACTED`.
- **Resposta**: `201` `{ data: RosterEntry }`.
- **Erros**: `400`, `404 ROSTER_NOT_FOUND | ATHLETE_NOT_FOUND`, `409 ROSTER_LOCKED | ATHLETE_ALREADY_ROSTERED`, `422 POSITION_MODALITY_MISMATCH | ROSTER_FULL`.

### `PATCH /api/v1/rosters/:id/entries/:entryId`
- **Body**: `{ primary_position_id?, secondary_position_id?, jersey_number?, squad_role?, is_active?, notes? }`.
- **Resposta**: `200` `{ data: RosterEntry }`.
- **Erros**: `400`, `404 ROSTER_ENTRY_NOT_FOUND`, `409 ROSTER_LOCKED`, `422 POSITION_MODALITY_MISMATCH`.

---

## 7. Presidentes (`/api/v1/presidents` — 2 endpoints)

### `GET /api/v1/presidents`
- **Query params**: `current` (`'false'` retorna histórico completo; qualquer outro valor retorna apenas atuais).
- **Resposta**: `200` `{ data: PresidentRecord[], total }`.

### `POST /api/v1/presidents/assign`
- **Body**: `{ team_id (req), person_id?, person?: { full_name (req), display_name?, nationality? }, role_title? (default 'Presidente'), term_start?, notes? }`.
- **Regra**: encerra automaticamente o mandato anterior (`is_current = 0`, `term_end = term_start`) preservando o histórico.
- **Resposta**: `201` `{ data: PresidentRecord }`.
- **Erros**: `400 PERSON_REQUIRED`, `404 TEAM_NOT_FOUND | PERSON_NOT_FOUND`.

---

## 8. Draft (`/api/v1/draft` — 6 endpoints)

### `GET /api/v1/draft/events`
- **Resposta**: `200` `{ data: DraftEvent[] (com total_picks, assigned_picks, traded_picks), total }`.

### `GET /api/v1/draft/:year`
- **Path param**: `:year` (inteiro, ex.: `2027`).
- **Query params**: `round` (inteiro opcional).
- **Resposta**: `200` `{ data: { event, picks (com was_traded), total_picks } }`.
- **Erros**: `400 INVALID_DRAFT_YEAR`, `404 DRAFT_EVENT_NOT_FOUND`.

### `PATCH /api/v1/draft/:year`
- **Body**: `{ name?, status?, rounds_count? (1..20), scheduled_date?, notes? }`.
- **Resposta**: `200` `{ data: DraftEvent }`.
- **Erros**: `400`, `404 DRAFT_EVENT_NOT_FOUND`.

### `POST /api/v1/draft/:year/picks`
- **Body**: `{ round_number (req), pick_in_round (req), overall_pick (req), original_team_id (req), current_team_id?, notes? }`.
- **Resposta**: `201` `{ data: DraftPick }`.
- **Erros**: `400`, `404 DRAFT_EVENT_NOT_FOUND | TEAM_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `POST /api/v1/draft/:year/swap`
- **Body**: `{ pick_a_id (req), pick_b_id (req), reason? }`.
- **Comportamento**: troca `current_team_id` entre duas picks dentro da mesma transação mantendo `overall_pick` e `original_team_id`.
- **Resposta**: `200` `{ data: { pickA, pickB } }`.
- **Erros**: `400`, `404 DRAFT_EVENT_NOT_FOUND | DRAFT_PICK_NOT_FOUND`.

### `PATCH /api/v1/draft/picks/:pickId`
- **Body**: `{ current_team_id?, selected_athlete_id?, status?, notes? }`.
- **Regras**: impede atleta duplicado no mesmo evento; preserva `original_team_id`; promove status para `ASSIGNED` ou `TRADED` automaticamente se não informado.
- **Resposta**: `200` `{ data: DraftPick & { was_traded } }`.
- **Erros**: `400`, `404 DRAFT_PICK_NOT_FOUND | TEAM_NOT_FOUND | ATHLETE_NOT_FOUND`, `409 DRAFT_PICK_LOCKED | ATHLETE_ALREADY_DRAFTED`.

---

## 9. Temporadas (`/api/v1/seasons` — 3 endpoints)

| Método | Caminho | Body / Params | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/seasons` | — | `200` `{ data: Season[], total }` | `500` |
| `POST` | `/api/v1/seasons` | `{ code (req), name (req), year (req 2024..2100), status?, start_date?, end_date?, notes? }` | `201` `{ data: Season }` | `400`, `409 UNIQUE_CONSTRAINT` |
| `PATCH` | `/api/v1/seasons/:id` | parcial (`id` ou `code`) | `200` `{ data: Season }` | `400`, `404 SEASON_NOT_FOUND` |

---

## 10. Competições, Fases e Grupos (`/api/v1/competitions` — 7 endpoints)

### `GET /api/v1/competitions`
- **Query params**: `modality_id`, `season_id`.
- **Resposta**: `200` `{ data: Competition[], total }`.

### `GET /api/v1/competitions/:id`
- **Resposta**: `200` `{ data: Competition & { stages (com groups e teams), matches } }`.
- **Erros**: `404 COMPETITION_NOT_FOUND`.

### `POST /api/v1/competitions`
- **Body**: `{ code (req), name (req), modality_id (req), season_id (req), rule_version_id?, format_type?, status?, description?, start_date?, end_date? }`.
- **Resposta**: `201` `{ data: Competition }` (`data_origin` sempre `'OFFICIAL_REGISTRY'`).
- **Erros**: `400`, `404 MODALITY_NOT_FOUND | SEASON_NOT_FOUND | RULE_VERSION_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/competitions/:id`
- **Body**: parcial de criação.
- **Resposta**: `200` `{ data: Competition }`.
- **Erros**: `400`, `404 COMPETITION_NOT_FOUND`.

### `POST /api/v1/competitions/:id/stages`
- **Body**: `{ stage_order (req 1..30), name (req), stage_type?, status?, rules_notes? }`.
- **Resposta**: `201` `{ data: CompetitionStage }`.
- **Erros**: `400`, `404 COMPETITION_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `POST /api/v1/competitions/stages/:stageId/groups`
- **Body**: `{ code (req), name (req), max_teams? (2..64), standings_rule? }`.
- **Resposta**: `201` `{ data: CompetitionGroup }`.
- **Erros**: `400`, `404 STAGE_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `POST /api/v1/competitions/groups/:groupId/teams`
- **Body**: `{ team_id (req), seed? (1..128) }`.
- **Resposta**: `201` `{ data: GroupTeam }`.
- **Erros**: `400`, `404 GROUP_NOT_FOUND | TEAM_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`, `422 GROUP_FULL`.

---

## 11. Partidas Oficiais (`/api/v1/matches` — 4 endpoints)

> Todos os endpoints de escrita verificam `isKnightLeagueGameSource(req, req.body)` e retornam **HTTP 403** gravando `BLOCKED_GAME_WRITE` em `entity_audit_log` se detectarem origem de jogo.

### `GET /api/v1/matches`
- **Query params**: `competition_id`, `modality_id`, `status`.
- **Resposta**: `200` `{ data: MatchRecord[] (com participants), total }`.

### `POST /api/v1/matches`
- **Body**: `{ match_code?, competition_id (req), stage_id (req), group_id?, modality_id?, rule_version_id?, round_label?, venue?, scheduled_at?, match_format_type?, notes?, participants?: [{ team_id?, athlete_id?, side_label (req), score_summary?, placement?, is_winner? }] }`.
- **Resposta**: `201` `{ data: MatchRecord }` (`is_official = true`, `data_source = 'OFFICIAL_MANUAL'`).
- **Erros**: `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `409 UNIQUE_CONSTRAINT`, `422 STAGE_COMPETITION_MISMATCH | GROUP_STAGE_MISMATCH | MATCH_MODALITY_MISMATCH | PARTICIPANT_INVALID`.

### `POST /api/v1/matches/:id/result`
- **Body**: `{ status? ('COMPLETED'|'AWARDED'), result_payload (req, objeto JSON livre conforme formato da modalidade), official_winner_team_id?, data_source? ('OFFICIAL_MANUAL'|'OFFICIAL_IMPORT'), notes?, participants_updates?: [{ participant_id (req), score_summary?, placement?, is_winner? }] }`.
- **Resposta**: `200` `{ data: MatchRecord }`.
- **Erros**: `400`, `403 GAME_RESULT_OVERWRITE_FORBIDDEN`, `404 MATCH_NOT_FOUND | TEAM_NOT_FOUND`.

### `PATCH /api/v1/matches/:id/status`
- **Body**: `{ status (req MatchStatus), notes? }`.
- **Resposta**: `200` `{ data: MatchRecord }`.
- **Erros**: `400`, `403 GAME_SOURCE_BLOCKED`, `404 MATCH_NOT_FOUND`.

---

## 12. Isolamento do Knight League Game (`/api/v1/game-isolation` — 2 endpoints)

### `GET /api/v1/game-isolation/records`
- **Resposta**: `200` `{ policy: { officialWriteAllowed: false, isolationMode: 'STRICT_SEPARATE_TABLE', description }, data: GameSandboxRecord[] (limite 100), blockedAttempts: AuditLogEntry[] (limite 50) }`.

### `POST /api/v1/game-isolation/records`
- **Body**: `{ external_match_ref (req), linked_official_match_id?, modality_id (req), payload (req, objeto JSON), notes? }`.
- **Resposta**: `201` `{ data: GameSandboxRecord & { official_match_mutated: false } }`.
- **Erros**: `400`, `404 MODALITY_NOT_FOUND | MATCH_NOT_FOUND`.

---

## 13. Ratings e Estatísticas (`/api/v1/ratings-stats` — 8 endpoints)

| Método | Caminho | Body / Regra Principal | Resposta | Erros |
| --- | --- | --- | --- | --- |
| `GET` | `/api/v1/ratings-stats/ratings/definitions` | Lista definições com `snapshots_count` | `200` `{ data, total }` | `500` |
| `POST` | `/api/v1/ratings-stats/ratings/definitions` | `{ code (req), name (req), scope (req 'ATHLETE'|'TEAM'), modality_id?, scale_min?, scale_max?, formula_status?, rule_version_id?, description? }` | `201` `{ data }` | `400`, `409`, `422 INVALID_SCALE` |
| `GET` | `/api/v1/ratings-stats/ratings/snapshots` | Lista últimos 200 snapshots | `200` `{ data, total }` | `500` |
| `POST` | `/api/v1/ratings-stats/ratings/snapshots` | `{ definition_id (req), entity_type (req), entity_id (req), season_id?, modality_id?, value?, confidence_note?, source? }` — bloqueia origem Game | `201` `{ data }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `422 RATING_SCOPE_MISMATCH | RATING_OUT_OF_RANGE` |
| `GET` | `/api/v1/ratings-stats/stats/definitions` | Lista definições com `records_count` | `200` `{ data, total }` | `500` |
| `POST` | `/api/v1/ratings-stats/stats/definitions` | `{ code (req), name (req), modality_id (req), entity_scope (req 'ATHLETE'|'TEAM'|'MATCH_PARTICIPANT'), unit (req), data_type?, aggregation_type?, status?, description? }` | `201` `{ data }` | `400`, `404 MODALITY_NOT_FOUND`, `409` |
| `GET` | `/api/v1/ratings-stats/stats/records` | Lista últimos 200 registros | `200` `{ data, total }` | `500` |
| `POST` | `/api/v1/ratings-stats/stats/records` | `{ metric_definition_id (req), match_id?, season_id?, entity_type (req), entity_id (req), value_numeric?, value_text?, data_source? }` — bloqueia origem Game | `201` `{ data }` | `400`, `403 GAME_SOURCE_BLOCKED`, `404`, `422 STAT_VALUE_REQUIRED` |

---

## 14. Regras Versionadas e Auditoria (`/api/v1/rules` — 4 endpoints)

### `GET /api/v1/rules`
- **Query params**: `modality_id`.
- **Resposta**: `200` `{ data: RuleVersion[], total }`.

### `POST /api/v1/rules`
- **Body**: `{ code (req), modality_id?, competition_id?, version_tag (req), title (req), summary?, status?, effective_from?, effective_to?, rules_payload?, supersedes_version_id? }`.
- **Regra**: se `status === 'ACTIVE'`, grava `is_locked = 1`. Se `supersedes_version_id` for informado, marca a versão anterior como `'SUPERSEDED'` (exceto se `'ARCHIVED'`).
- **Resposta**: `201` `{ data: RuleVersion }`.
- **Erros**: `400`, `404 SUPERSEDED_VERSION_NOT_FOUND`, `409 UNIQUE_CONSTRAINT`.

### `PATCH /api/v1/rules/:id`
- **Body**: `{ title?, version_tag?, summary?, status?, effective_from?, effective_to?, rules_payload?, lock? }`.
- **Regra**: trigger `RULE_VERSION_LOCKED` bloqueia alteração de `title`, `version_tag`, `rules_payload_json` ou destravamento quando `is_locked = 1`.
- **Resposta**: `200` `{ data: RuleVersion }`.
- **Erros**: `400`, `404 RULE_VERSION_NOT_FOUND`, `409 RULE_VERSION_LOCKED`.

### `GET /api/v1/rules/audit-log`
- **Query params**: `entity_type`, `action`, `limit` (`1..300`, padrão `80`).
- **Resposta**: `200` `{ data: AuditLogEntry[], total }`.
