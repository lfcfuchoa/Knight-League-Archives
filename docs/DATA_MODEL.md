# Knight League Core — Modelo de Dados

Versão do Schema: `1.0.0` (fonte de verdade: `server/db/schema.ts`)
Banco de Dados: **SQLite** nativo (`node:sqlite` / `DatabaseSync`), `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`.
Contagem exata no DDL: **25 tabelas** (24 de domínio + `schema_migrations`), **6 triggers**, **2 índices únicos parciais** e **11 índices auxiliares**.

## Princípios Arquiteturais

1. **Modalidades heterogêneas**: cada uma das 12 modalidades possui `match_format_type` e `match_format_schema_json` próprios. Não se assume formato ou placar único.
2. **Sem engines de simulação**: todas as 12 modalidades iniciam com `engine_status = 'NOT_IMPLEMENTED'`.
3. **Sem estatísticas ou regulamentos inventados**: modalidades (`MOD-01`..`MOD-12`) e equipes (`KL-01`..`KL-48`) são registros iniciais editáveis (`is_provisional = 1`). `rating_snapshots`, `stat_records`, `competitions` e `matches` iniciam vazios.
4. **Separação Campeonato vs. Knight League Game**: tabelas oficiais (`matches`, `rating_snapshots`, `stat_records`) não aceitam `data_source` de jogo (`CHECK` no SQLite + bloqueio HTTP `403` na API). Saídas de simulação vão exclusivamente para `game_simulation_records`.
5. **Pessoa separada de papel**: `people` armazena a identidade base; `athletes` (1:1) e `team_presidents` (N:N histórico) vinculam papéis.
6. **Versionamento e auditoria**: `rule_versions` trava alterações estruturais quando `is_locked = 1` via trigger; `entity_audit_log` bloqueia `UPDATE` e `DELETE` via trigger.

## Diagrama Lógico (Resumo de Relacionamentos)

```text
seasons ──────────┬──< rosters >──────── modalities ──< modality_positions
                  ├──< competitions >───┘      │
                  ├──< rating_snapshots        ├──< rule_versions (self-ref supersedes_version_id)
                  └──< stat_records            ├──< stat_metric_definitions ──< stat_records
                                               └──< game_simulation_records (ISOLADA)

teams ────────────┬──< team_presidents >─── people ──(1:1)── athletes
                  ├──< rosters ──< roster_entries >──────────┘
                  ├──< draft_picks (original_team_id & current_team_id) >── draft_events
                  ├──< group_teams >── competition_groups >── competition_stages >── competitions
                  └──< matches (official_winner_team_id) >── competition_stages / competitions
                         └──< match_participants (team_id OU athlete_id)

entity_audit_log (append-only, sem FK para preservar histórico mesmo após exclusões lógicas)
schema_migrations (controle de versão do DDL)
```

## Catálogo Completo de Tabelas (25)

### Controle e Temporadas

#### 1. `schema_migrations`
| Coluna | Tipo / Restrição |
| --- | --- |
| `version` | `TEXT PRIMARY KEY` |
| `description` | `TEXT NOT NULL` |
| `applied_at` | `TEXT NOT NULL` |

#### 2. `seasons`
| Coluna | Tipo / Restrição |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `code` | `TEXT NOT NULL UNIQUE` |
| `name` | `TEXT NOT NULL` |
| `year` | `INTEGER NOT NULL UNIQUE CHECK (2024..2100)` |
| `status` | `TEXT NOT NULL DEFAULT 'PLANNED' CHECK ('PLANNED','ACTIVE','ARCHIVED')` |
| `start_date`, `end_date`, `notes` | `TEXT NULL` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

- **Imutabilidade via API**: `code` e `year` são imutáveis após a criação (`PATCH /api/v1/seasons/:id` rejeita esses campos com HTTP `400 VALIDATION_ERROR`) para preservar códigos derivados (como códigos de elencos) e integridade histórica.

### Modalidades, Posições e Regras

#### 3. `modalities`
| Coluna | Tipo / Restrição |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `code` | `TEXT NOT NULL UNIQUE` |
| `name` | `TEXT NOT NULL` |
| `slug` | `TEXT NOT NULL UNIQUE` |
| `category` | `TEXT NOT NULL DEFAULT 'PENDING_CLASSIFICATION'` |
| `description` | `TEXT NULL` |
| `match_format_type` | `TEXT NOT NULL DEFAULT 'CUSTOM_PENDING'` (`CUSTOM_PENDING`, `TIME_BASED_GOALS`, `SETS_BASED`, `POINTS_RANKING`, `ROUNDS_BASED`, `MULTI_HEAT`, `HEAD_TO_HEAD_BOARD`, `OBJECTIVE_BASED`) |
| `match_format_schema_json` | `TEXT NULL` (JSON flexível específico da modalidade) |
| `roster_min_size`, `roster_max_size` | `INTEGER NULL CHECK (>= 0)` |
| `regulation_status` | `TEXT NOT NULL DEFAULT 'PENDING'` (`PENDING`, `DRAFT`, `UNDER_REVIEW`, `APPROVED`, `LOCKED`) |
| `engine_status` | `TEXT NOT NULL DEFAULT 'NOT_IMPLEMENTED'` (`NOT_IMPLEMENTED`, `SPEC_PENDING`) |
| `active_rule_version_id` | `TEXT NULL` (validado na camada de aplicação contra `rule_versions.id`; sem FK no DDL para evitar dependência circular com `rule_versions.modality_id`) |
| `is_provisional` | `INTEGER NOT NULL DEFAULT 1 CHECK (0,1)` |
| `display_order` | `INTEGER NOT NULL` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

#### 4. `rule_versions`
| Coluna | Tipo / Restrição |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `code` | `TEXT NOT NULL UNIQUE` |
| `modality_id` | `TEXT NULL REFERENCES modalities(id) ON DELETE RESTRICT` |
| `competition_id` | `TEXT NULL` |
| `version_tag` | `TEXT NOT NULL` |
| `title` | `TEXT NOT NULL` |
| `summary` | `TEXT NULL` |
| `status` | `TEXT NOT NULL DEFAULT 'PENDING'` (`PENDING`, `DRAFT`, `UNDER_REVIEW`, `ACTIVE`, `SUPERSEDED`, `ARCHIVED`) |
| `effective_from`, `effective_to` | `TEXT NULL` |
| `rules_payload_json` | `TEXT NULL` |
| `is_locked` | `INTEGER NOT NULL DEFAULT 0 CHECK (0,1)` |
| `supersedes_version_id` | `TEXT NULL REFERENCES rule_versions(id) ON DELETE RESTRICT` |
| `created_by` | `TEXT NOT NULL DEFAULT 'system'` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

#### 5. `modality_positions`
| Coluna | Tipo / Restrição |
| --- | --- |
| `id` | `TEXT PRIMARY KEY` |
| `modality_id` | `TEXT NOT NULL REFERENCES modalities(id) ON DELETE CASCADE` |
| `code` | `TEXT NOT NULL` (`UNIQUE (modality_id, code)`) |
| `name` | `TEXT NOT NULL` |
| `abbreviation` | `TEXT NOT NULL` |
| `slot_order` | `INTEGER NOT NULL DEFAULT 1` |
| `is_required` | `INTEGER NOT NULL DEFAULT 0 CHECK (0,1)` |
| `regulation_status` | `TEXT NOT NULL DEFAULT 'PENDING'` (`PENDING`, `DRAFT`, `APPROVED`) |
| `description` | `TEXT NULL` |
| `created_at`, `updated_at` | `TEXT NOT NULL` |

### Pessoas, Equipes, Presidentes e Atletas

#### 6. `people`
`id (PK)`, `person_code (UNIQUE)`, `full_name`, `display_name`, `birth_date`, `nationality`, `document_code (UNIQUE NULL)`, `status ('ACTIVE','INACTIVE','ARCHIVED')`, `is_provisional (0/1)`, `metadata_json`, `created_at`, `updated_at`.

#### 7. `teams`
`id (PK)`, `code (UNIQUE)`, `name`, `short_name`, `slug (UNIQUE)`, `city`, `country`, `founded_year (1900..2100)`, `status ('ACTIVE','PENDING_SETUP','SUSPENDED','INACTIVE')`, `is_official (0/1)`, `is_provisional (0/1)`, `official_order (UNIQUE NULL)`, `notes`, `metadata_json`, `created_at`, `updated_at`.

#### 8. `team_presidents`
`id (PK)`, `team_id (FK teams RESTRICT)`, `person_id (FK people RESTRICT)`, `role_title (default 'Presidente')`, `term_start`, `term_end`, `is_current (0/1)`, `notes`, `created_at`, `updated_at`.
- **Índice único parcial**: `idx_team_presidents_one_current` em `(team_id) WHERE is_current = 1`.

#### 9. `athletes`
`id (PK)`, `person_id (UNIQUE FK people RESTRICT)`, `athlete_code (UNIQUE)`, `status ('FREE_AGENT','CONTRACTED','DRAFT_PROSPECT','INACTIVE','RETIRED')`, `draft_eligible (0/1)`, `draft_year (2024..2100)`, `dominant_hand_or_side`, `bio_notes`, `created_at`, `updated_at`.

### Elencos

#### 10. `rosters`
`id (PK)`, `code (UNIQUE)`, `team_id (FK teams RESTRICT)`, `modality_id (FK modalities RESTRICT)`, `season_id (FK seasons RESTRICT)`, `name`, `status ('DRAFT','SUBMITTED','APPROVED','LOCKED')`, `min_athletes (>=0)`, `max_athletes (>=0)`, `notes`, `created_at`, `updated_at`.
- **Restrição única**: `UNIQUE (team_id, modality_id, season_id)`.

#### 11. `roster_entries`
`id (PK)`, `roster_id (FK rosters CASCADE)`, `athlete_id (FK athletes RESTRICT)`, `primary_position_id (FK modality_positions RESTRICT)`, `secondary_position_id (FK modality_positions RESTRICT)`, `jersey_number (0..999)`, `squad_role ('STARTER','RESERVE','CAPTAIN','WILDCARD','DEVELOPMENT','UNASSIGNED')`, `joined_at`, `left_at`, `is_active (0/1)`, `notes`, `created_at`, `updated_at`.
- **Índice único parcial**: `idx_roster_entries_active_unique` em `(roster_id, athlete_id) WHERE is_active = 1`.
- **Regra de aplicação adicional**: impede o mesmo atleta ativo em duas equipes diferentes na mesma `modality_id` + `season_id`.

### Draft

#### 12. `draft_events`
`id (PK)`, `code (UNIQUE)`, `year (UNIQUE 2024..2100)`, `name`, `status ('PLANNED','ORDER_PENDING','ORDER_CONFIRMED','IN_PROGRESS','COMPLETED')`, `rounds_count (>=1 NULL)`, `modality_id (FK modalities RESTRICT NULL)`, `rule_version_id (FK rule_versions RESTRICT NULL)`, `scheduled_date`, `notes`, `created_at`, `updated_at`.

#### 13. `draft_picks`
`id (PK)`, `draft_event_id (FK draft_events CASCADE)`, `round_number (>=1)`, `pick_in_round (>=1)`, `overall_pick (>=1)`, `original_team_id (FK teams RESTRICT)`, `current_team_id (FK teams RESTRICT)`, `selected_athlete_id (FK athletes RESTRICT NULL)`, `status ('OPEN','ASSIGNED','TRADED','LOCKED')`, `notes`, `updated_at`.
- **Restrições únicas**: `UNIQUE (draft_event_id, overall_pick)` e `UNIQUE (draft_event_id, round_number, pick_in_round)`.

### Competições, Fases, Grupos e Partidas

#### 14. `competitions`
`id (PK)`, `code (UNIQUE)`, `name`, `modality_id (FK modalities RESTRICT)`, `season_id (FK seasons RESTRICT)`, `rule_version_id (FK rule_versions RESTRICT NULL)`, `format_type ('PENDING_REGULATION','LEAGUE','GROUPS_AND_KNOCKOUT','KNOCKOUT','SWISS','CIRCUIT','CUSTOM_MULTI_STAGE')`, `status ('DRAFT','PENDING_REGULATION','SCHEDULED','IN_PROGRESS','COMPLETED','CANCELLED')`, `data_origin CHECK ('OFFICIAL_REGISTRY','IMPORTED_VERIFIED')`, `description`, `start_date`, `end_date`, `created_at`, `updated_at`.
- **Imutabilidade via API**: `code`, `modality_id` e `season_id` são imutáveis após a criação (`PATCH /api/v1/competitions/:id` rejeita esses campos com HTTP `400 VALIDATION_ERROR`) para preservar histórico e consistência com partidas.

#### 15. `competition_stages`
`id (PK)`, `competition_id (FK competitions CASCADE)`, `stage_order (>=1)`, `name`, `stage_type ('GROUP_STAGE','LEAGUE_PHASE','KNOCKOUT','SWISS','PLAY_IN','FINAL','HEAT_SERIES','CUSTOM_PENDING')`, `status ('PLANNED','ACTIVE','COMPLETED','CANCELLED')`, `rules_notes`, `created_at`, `updated_at`.
- **Restrição única**: `UNIQUE (competition_id, stage_order)`.

#### 16. `competition_groups`
`id (PK)`, `stage_id (FK competition_stages CASCADE)`, `code`, `name`, `max_teams (>=2 NULL)`, `standings_rule_json`, `created_at`, `updated_at`.
- **Restrição única**: `UNIQUE (stage_id, code)`.

#### 17. `group_teams`
`id (PK)`, `group_id (FK competition_groups CASCADE)`, `team_id (FK teams RESTRICT)`, `seed (>=1 NULL)`, `created_at`.
- **Restrição única**: `UNIQUE (group_id, team_id)`.

#### 18. `matches`
`id (PK)`, `match_code (UNIQUE)`, `competition_id (FK competitions RESTRICT)`, `stage_id (FK competition_stages RESTRICT)`, `group_id (FK competition_groups SET NULL)`, `modality_id (FK modalities RESTRICT)`, `rule_version_id (FK rule_versions RESTRICT NULL)`, `round_label`, `venue`, `scheduled_at`, `status ('SCHEDULED','LIVE','COMPLETED','POSTPONED','CANCELLED','AWARDED')`, `match_format_type (8 valores)`, `result_payload_json`, `official_winner_team_id (FK teams RESTRICT NULL)`, `data_source CHECK ('OFFICIAL_MANUAL','OFFICIAL_IMPORT')`, `is_official (0/1)`, `notes`, `created_at`, `updated_at`.

#### 19. `match_participants`
`id (PK)`, `match_id (FK matches CASCADE)`, `team_id (FK teams RESTRICT NULL)`, `athlete_id (FK athletes RESTRICT NULL)`, `side_label`, `score_summary_json`, `placement (>=1 NULL)`, `is_winner (0/1 NULL)`, `created_at`.
- **Restrição**: `CHECK (team_id IS NOT NULL OR athlete_id IS NOT NULL)`.

### Isolamento Knight League Game

#### 20. `game_simulation_records`
`id (PK)`, `external_match_ref`, `linked_official_match_id (FK matches SET NULL)`, `modality_id (FK modalities RESTRICT)`, `source_system (default 'KNIGHT_LEAGUE_GAME')`, `payload_json (NOT NULL)`, `isolation_status ('ISOLATED_NON_OFFICIAL','REVIEW_ARCHIVED')`, `notes`, `received_at`.

### Ratings e Estatísticas (Preparadas, sem dados fictícios)

#### 21. `rating_definitions`
`id (PK)`, `code (UNIQUE)`, `name`, `modality_id (FK modalities RESTRICT NULL)`, `scope ('ATHLETE','TEAM')`, `scale_min`, `scale_max`, `formula_status ('PENDING_DEFINITION','DRAFT','APPROVED')`, `rule_version_id (FK rule_versions RESTRICT NULL)`, `description`, `created_at`, `updated_at`.

#### 22. `rating_snapshots`
`id (PK)`, `definition_id (FK rating_definitions RESTRICT)`, `entity_type ('ATHLETE','TEAM')`, `entity_id`, `season_id (FK seasons RESTRICT NULL)`, `modality_id (FK modalities RESTRICT NULL)`, `value (REAL NULL)`, `confidence_note`, `source ('OFFICIAL_CALCULATION','MANUAL_APPROVED')`, `recorded_by`, `recorded_at`.

#### 23. `stat_metric_definitions`
`id (PK)`, `code (UNIQUE)`, `name`, `modality_id (FK modalities RESTRICT)`, `entity_scope ('ATHLETE','TEAM','MATCH_PARTICIPANT')`, `unit`, `data_type ('INTEGER','DECIMAL','DURATION_MS','PERCENTAGE','TEXT')`, `aggregation_type ('SUM','AVG','MAX','MIN','LAST','NONE')`, `status ('PENDING_DEFINITION','ACTIVE','DEPRECATED')`, `description`, `created_at`, `updated_at`.

#### 24. `stat_records`
`id (PK)`, `metric_definition_id (FK stat_metric_definitions RESTRICT)`, `match_id (FK matches RESTRICT NULL)`, `season_id (FK seasons RESTRICT NULL)`, `entity_type ('ATHLETE','TEAM')`, `entity_id`, `value_numeric`, `value_text`, `data_source ('OFFICIAL_MANUAL','OFFICIAL_IMPORT')`, `recorded_by`, `recorded_at`.

### Auditoria Imutável

#### 25. `entity_audit_log`
`id (PK)`, `entity_type`, `entity_id`, `action`, `before_json`, `after_json`, `actor`, `source`, `reason`, `created_at`.

## Triggers de Integridade (6)

1. `trg_rule_versions_immutable_when_locked` (`BEFORE UPDATE ON rule_versions`): impede alterar `title`, `version_tag`, `rules_payload_json` ou `is_locked` quando `OLD.is_locked = 1` (`RULE_VERSION_LOCKED`).
2. `trg_roster_entry_primary_position_modality_insert` (`BEFORE INSERT ON roster_entries`): valida que `primary_position_id` pertence à mesma `modality_id` do elenco (`POSITION_MODALITY_MISMATCH`).
3. `trg_roster_entry_primary_position_modality_update` (`BEFORE UPDATE ON roster_entries`): mesma validação em atualizações.
4. `trg_match_competition_modality_insert` (`BEFORE INSERT ON matches`): valida que `matches.modality_id = competitions.modality_id` (`MATCH_MODALITY_MISMATCH`).
5. `trg_audit_log_no_delete` (`BEFORE DELETE ON entity_audit_log`): impede exclusões (`AUDIT_LOG_IMMUTABLE`).
6. `trg_audit_log_no_update` (`BEFORE UPDATE ON entity_audit_log`): impede alterações (`AUDIT_LOG_IMMUTABLE`).

## Índices (13)

- Únicos parciais (2): `idx_team_presidents_one_current`, `idx_roster_entries_active_unique`.
- Auxiliares (11): `idx_teams_status`, `idx_people_display_name`, `idx_athletes_status`, `idx_rosters_lookup`, `idx_roster_entries_athlete`, `idx_draft_picks_event_order`, `idx_competitions_modality_season`, `idx_matches_comp_stage`, `idx_game_sim_modality`, `idx_audit_entity`, `idx_audit_created_at`.

## Seed Inicial Idempotente (`server/db/seed.ts`)

| Entidade | Quantidade | Estado Inicial |
| --- | --- | --- |
| `seasons` | 1 | `S2027` (`PLANNED`) |
| `rule_versions` | 1 | `CORE-RULES-0.1.0` (`0.1.0-pending`, `PENDING`, `is_locked = 0`) |
| `modalities` | 12 | `MOD-01` .. `MOD-12` (`CUSTOM_PENDING`, `PENDING`, `NOT_IMPLEMENTED`, `is_provisional = 1`) |
| `teams` | 48 | `KL-01` .. `KL-48` (`PENDING_SETUP`, `is_official = 1`, `is_provisional = 1`) |
| `draft_events` | 1 | `DRAFT-2027` (`ORDER_PENDING`, `rounds_count = NULL`) |
| `draft_picks` | 48 | Rodada 1, picks `1..48` (`OPEN`, `selected_athlete_id = NULL`) |
| `people`, `athletes`, `rosters`, `team_presidents`, `competitions`, `matches`, `rating_snapshots`, `stat_records`, `game_simulation_records` | 0 | Vazios (sem dados ou estatísticas inventadas) |

## Armazenamento SQLite vs. Contrato REST (`/api/v1`)

O DDL SQLite não deve ser usado como substituto direto dos DTOs REST (`docs/openapi.yaml`). As principais diferenças reais de serialização e lacunas pendentes são:

1. **Flags (`INTEGER 0|1` vs. `boolean`)**: no banco todas as flags são `INTEGER CHECK (0,1)`. Na API REST, a maioria é convertida para `boolean`, **exceto 3 sub-objetos aninhados** que retornam `0 | 1` bruto:
   - `GET /api/v1/people/:id` → `athlete_profile.draft_eligible`
   - `GET /api/v1/people/:id` → `presidencies[].is_current`
   - `GET /api/v1/athletes/:id` → `roster_history[].is_active`
2. **Colunas JSON (`*_json`)**: a API retorna **duplamente** a string `TEXT` bruta (`*_json`) e o objeto parseado (`object | null`), exceto em `GET /api/v1/game-isolation/records` → `blockedAttempts[]`, que retorna `before_json`, `after_json` e `after` (**sem** `before` parseado).
3. **Datas e timezone**: `birth_date`, `term_start` (default `YYYY-MM-DD`) e `term_end` usam data civil; timestamps de auditoria (`created_at`, `updated_at`, `joined_at`, `left_at`, `recorded_at`, `received_at`) usam UTC ISO-8601 (`toISOString()`); entradas `optionalDate` aceitam `YYYY-MM-DD` ou ISO-8601 com/sem offset sem normalização forçada para UTC.
4. **Incompatibilidade `MATCH_PARTICIPANT` e FKs polimórficas (`C11`)**: `stat_metric_definitions.entity_scope` aceita `'MATCH_PARTICIPANT'`, mas `stat_records.entity_type` aceita apenas `'ATHLETE'` ou `'TEAM'`. Além disso, `rating_snapshots.entity_id` e `stat_records.entity_id` são colunas polimórficas **sem FK no DDL** e sem validação de existência na camada de aplicação atual.
5. **Dados pessoais sensíveis (`C14`)**: `people.document_code` e `people.birth_date` são armazenados em texto simples e expostos nos endpoints `/people` sem autenticação/RBAC. A política de privacidade e audiência está **PENDENTE DE DEFINIÇÃO**.
6. **Entidades e atributos oficiais ausentes (`C12`, `C13`, `C15`)**: o schema atual **não modela**:
   - associação de competições às identidades **QUALIFIER**, **MAJOR** e **THE CROWN**;
   - critérios fechados de classificação, desempate e progressão de chaveamento (`standings_rule_json` é JSON livre);
   - cores, logos, brasões ou identidade visual oficial das 48 equipes.

