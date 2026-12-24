import type { KnightDb } from './connection.ts';

export const SCHEMA_VERSION = '1.0.0';

export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seasons (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  year INTEGER NOT NULL UNIQUE CHECK (year >= 2024 AND year <= 2100),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (status IN ('PLANNED', 'ACTIVE', 'ARCHIVED')),
  start_date TEXT,
  end_date TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS modalities (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL DEFAULT 'PENDING_CLASSIFICATION',
  description TEXT,
  match_format_type TEXT NOT NULL DEFAULT 'CUSTOM_PENDING' CHECK (
    match_format_type IN (
      'CUSTOM_PENDING',
      'TIME_BASED_GOALS',
      'SETS_BASED',
      'POINTS_RANKING',
      'ROUNDS_BASED',
      'MULTI_HEAT',
      'HEAD_TO_HEAD_BOARD',
      'OBJECTIVE_BASED'
    )
  ),
  match_format_schema_json TEXT,
  roster_min_size INTEGER CHECK (roster_min_size IS NULL OR roster_min_size >= 0),
  roster_max_size INTEGER CHECK (roster_max_size IS NULL OR roster_max_size >= 0),
  regulation_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    regulation_status IN ('PENDING', 'DRAFT', 'UNDER_REVIEW', 'APPROVED', 'LOCKED')
  ),
  engine_status TEXT NOT NULL DEFAULT 'NOT_IMPLEMENTED' CHECK (
    engine_status IN ('NOT_IMPLEMENTED', 'SPEC_PENDING')
  ),
  active_rule_version_id TEXT,
  is_provisional INTEGER NOT NULL DEFAULT 1 CHECK (is_provisional IN (0, 1)),
  display_order INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rule_versions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  modality_id TEXT REFERENCES modalities(id) ON DELETE RESTRICT,
  competition_id TEXT,
  version_tag TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT,
  status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    status IN ('PENDING', 'DRAFT', 'UNDER_REVIEW', 'ACTIVE', 'SUPERSEDED', 'ARCHIVED')
  ),
  effective_from TEXT,
  effective_to TEXT,
  rules_payload_json TEXT,
  is_locked INTEGER NOT NULL DEFAULT 0 CHECK (is_locked IN (0, 1)),
  supersedes_version_id TEXT REFERENCES rule_versions(id) ON DELETE RESTRICT,
  created_by TEXT NOT NULL DEFAULT 'system',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS modality_positions (
  id TEXT PRIMARY KEY,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL,
  slot_order INTEGER NOT NULL DEFAULT 1,
  is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
  regulation_status TEXT NOT NULL DEFAULT 'PENDING' CHECK (
    regulation_status IN ('PENDING', 'DRAFT', 'APPROVED')
  ),
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (modality_id, code)
);

CREATE TABLE IF NOT EXISTS people (
  id TEXT PRIMARY KEY,
  person_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  display_name TEXT NOT NULL,
  birth_date TEXT,
  nationality TEXT,
  document_code TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INACTIVE', 'ARCHIVED')),
  is_provisional INTEGER NOT NULL DEFAULT 0 CHECK (is_provisional IN (0, 1)),
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS teams (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  short_name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  city TEXT,
  country TEXT,
  founded_year INTEGER CHECK (founded_year IS NULL OR (founded_year >= 1900 AND founded_year <= 2100)),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'PENDING_SETUP', 'SUSPENDED', 'INACTIVE')),
  is_official INTEGER NOT NULL DEFAULT 1 CHECK (is_official IN (0, 1)),
  is_provisional INTEGER NOT NULL DEFAULT 1 CHECK (is_provisional IN (0, 1)),
  official_order INTEGER UNIQUE,
  notes TEXT,
  metadata_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS team_presidents (
  id TEXT PRIMARY KEY,
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  person_id TEXT NOT NULL REFERENCES people(id) ON DELETE RESTRICT,
  role_title TEXT NOT NULL DEFAULT 'Presidente',
  term_start TEXT NOT NULL,
  term_end TEXT,
  is_current INTEGER NOT NULL DEFAULT 1 CHECK (is_current IN (0, 1)),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_team_presidents_one_current
  ON team_presidents(team_id)
  WHERE is_current = 1;

CREATE TABLE IF NOT EXISTS athletes (
  id TEXT PRIMARY KEY,
  person_id TEXT NOT NULL UNIQUE REFERENCES people(id) ON DELETE RESTRICT,
  athlete_code TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'FREE_AGENT' CHECK (
    status IN ('FREE_AGENT', 'CONTRACTED', 'DRAFT_PROSPECT', 'INACTIVE', 'RETIRED')
  ),
  draft_eligible INTEGER NOT NULL DEFAULT 0 CHECK (draft_eligible IN (0, 1)),
  draft_year INTEGER CHECK (draft_year IS NULL OR (draft_year >= 2024 AND draft_year <= 2100)),
  dominant_hand_or_side TEXT,
  bio_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rosters (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DRAFT' CHECK (
    status IN ('DRAFT', 'SUBMITTED', 'APPROVED', 'LOCKED')
  ),
  min_athletes INTEGER CHECK (min_athletes IS NULL OR min_athletes >= 0),
  max_athletes INTEGER CHECK (max_athletes IS NULL OR max_athletes >= 0),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (team_id, modality_id, season_id)
);

CREATE TABLE IF NOT EXISTS roster_entries (
  id TEXT PRIMARY KEY,
  roster_id TEXT NOT NULL REFERENCES rosters(id) ON DELETE CASCADE,
  athlete_id TEXT NOT NULL REFERENCES athletes(id) ON DELETE RESTRICT,
  primary_position_id TEXT REFERENCES modality_positions(id) ON DELETE RESTRICT,
  secondary_position_id TEXT REFERENCES modality_positions(id) ON DELETE RESTRICT,
  jersey_number INTEGER CHECK (jersey_number IS NULL OR (jersey_number >= 0 AND jersey_number <= 999)),
  squad_role TEXT NOT NULL DEFAULT 'UNASSIGNED' CHECK (
    squad_role IN ('STARTER', 'RESERVE', 'CAPTAIN', 'WILDCARD', 'DEVELOPMENT', 'UNASSIGNED')
  ),
  joined_at TEXT NOT NULL,
  left_at TEXT,
  is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_roster_entries_active_unique
  ON roster_entries(roster_id, athlete_id)
  WHERE is_active = 1;

CREATE TABLE IF NOT EXISTS draft_events (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  year INTEGER NOT NULL UNIQUE CHECK (year >= 2024 AND year <= 2100),
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'ORDER_PENDING' CHECK (
    status IN ('PLANNED', 'ORDER_PENDING', 'ORDER_CONFIRMED', 'IN_PROGRESS', 'COMPLETED')
  ),
  rounds_count INTEGER CHECK (rounds_count IS NULL OR rounds_count >= 1),
  modality_id TEXT REFERENCES modalities(id) ON DELETE RESTRICT,
  rule_version_id TEXT REFERENCES rule_versions(id) ON DELETE RESTRICT,
  scheduled_date TEXT,
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS draft_picks (
  id TEXT PRIMARY KEY,
  draft_event_id TEXT NOT NULL REFERENCES draft_events(id) ON DELETE CASCADE,
  round_number INTEGER NOT NULL CHECK (round_number >= 1),
  pick_in_round INTEGER NOT NULL CHECK (pick_in_round >= 1),
  overall_pick INTEGER NOT NULL CHECK (overall_pick >= 1),
  original_team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  current_team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  selected_athlete_id TEXT REFERENCES athletes(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (
    status IN ('OPEN', 'ASSIGNED', 'TRADED', 'LOCKED')
  ),
  notes TEXT,
  updated_at TEXT NOT NULL,
  UNIQUE (draft_event_id, overall_pick),
  UNIQUE (draft_event_id, round_number, pick_in_round)
);

CREATE TABLE IF NOT EXISTS competitions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
  season_id TEXT NOT NULL REFERENCES seasons(id) ON DELETE RESTRICT,
  rule_version_id TEXT REFERENCES rule_versions(id) ON DELETE RESTRICT,
  format_type TEXT NOT NULL DEFAULT 'PENDING_REGULATION' CHECK (
    format_type IN (
      'PENDING_REGULATION',
      'LEAGUE',
      'GROUPS_AND_KNOCKOUT',
      'KNOCKOUT',
      'SWISS',
      'CIRCUIT',
      'CUSTOM_MULTI_STAGE'
    )
  ),
  status TEXT NOT NULL DEFAULT 'PENDING_REGULATION' CHECK (
    status IN ('DRAFT', 'PENDING_REGULATION', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED')
  ),
  data_origin TEXT NOT NULL DEFAULT 'OFFICIAL_REGISTRY' CHECK (
    data_origin IN ('OFFICIAL_REGISTRY', 'IMPORTED_VERIFIED')
  ),
  description TEXT,
  start_date TEXT,
  end_date TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS competition_stages (
  id TEXT PRIMARY KEY,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE CASCADE,
  stage_order INTEGER NOT NULL CHECK (stage_order >= 1),
  name TEXT NOT NULL,
  stage_type TEXT NOT NULL DEFAULT 'CUSTOM_PENDING' CHECK (
    stage_type IN ('GROUP_STAGE', 'LEAGUE_PHASE', 'KNOCKOUT', 'SWISS', 'PLAY_IN', 'FINAL', 'HEAT_SERIES', 'CUSTOM_PENDING')
  ),
  status TEXT NOT NULL DEFAULT 'PLANNED' CHECK (
    status IN ('PLANNED', 'ACTIVE', 'COMPLETED', 'CANCELLED')
  ),
  rules_notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (competition_id, stage_order)
);

CREATE TABLE IF NOT EXISTS competition_groups (
  id TEXT PRIMARY KEY,
  stage_id TEXT NOT NULL REFERENCES competition_stages(id) ON DELETE CASCADE,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  max_teams INTEGER CHECK (max_teams IS NULL OR max_teams >= 2),
  standings_rule_json TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (stage_id, code)
);

CREATE TABLE IF NOT EXISTS group_teams (
  id TEXT PRIMARY KEY,
  group_id TEXT NOT NULL REFERENCES competition_groups(id) ON DELETE CASCADE,
  team_id TEXT NOT NULL REFERENCES teams(id) ON DELETE RESTRICT,
  seed INTEGER CHECK (seed IS NULL OR seed >= 1),
  created_at TEXT NOT NULL,
  UNIQUE (group_id, team_id)
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  match_code TEXT NOT NULL UNIQUE,
  competition_id TEXT NOT NULL REFERENCES competitions(id) ON DELETE RESTRICT,
  stage_id TEXT NOT NULL REFERENCES competition_stages(id) ON DELETE RESTRICT,
  group_id TEXT REFERENCES competition_groups(id) ON DELETE SET NULL,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
  rule_version_id TEXT REFERENCES rule_versions(id) ON DELETE RESTRICT,
  round_label TEXT,
  venue TEXT,
  scheduled_at TEXT,
  status TEXT NOT NULL DEFAULT 'SCHEDULED' CHECK (
    status IN ('SCHEDULED', 'LIVE', 'COMPLETED', 'POSTPONED', 'CANCELLED', 'AWARDED')
  ),
  match_format_type TEXT NOT NULL DEFAULT 'CUSTOM_PENDING' CHECK (
    match_format_type IN (
      'CUSTOM_PENDING',
      'TIME_BASED_GOALS',
      'SETS_BASED',
      'POINTS_RANKING',
      'ROUNDS_BASED',
      'MULTI_HEAT',
      'HEAD_TO_HEAD_BOARD',
      'OBJECTIVE_BASED'
    )
  ),
  result_payload_json TEXT,
  official_winner_team_id TEXT REFERENCES teams(id) ON DELETE RESTRICT,
  data_source TEXT NOT NULL DEFAULT 'OFFICIAL_MANUAL' CHECK (
    data_source IN ('OFFICIAL_MANUAL', 'OFFICIAL_IMPORT')
  ),
  is_official INTEGER NOT NULL DEFAULT 1 CHECK (is_official IN (0, 1)),
  notes TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS match_participants (
  id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  team_id TEXT REFERENCES teams(id) ON DELETE RESTRICT,
  athlete_id TEXT REFERENCES athletes(id) ON DELETE RESTRICT,
  side_label TEXT NOT NULL,
  score_summary_json TEXT,
  placement INTEGER CHECK (placement IS NULL OR placement >= 1),
  is_winner INTEGER CHECK (is_winner IS NULL OR is_winner IN (0, 1)),
  created_at TEXT NOT NULL,
  CHECK (team_id IS NOT NULL OR athlete_id IS NOT NULL)
);

CREATE TABLE IF NOT EXISTS game_simulation_records (
  id TEXT PRIMARY KEY,
  external_match_ref TEXT NOT NULL,
  linked_official_match_id TEXT REFERENCES matches(id) ON DELETE SET NULL,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
  source_system TEXT NOT NULL DEFAULT 'KNIGHT_LEAGUE_GAME',
  payload_json TEXT NOT NULL,
  isolation_status TEXT NOT NULL DEFAULT 'ISOLATED_NON_OFFICIAL' CHECK (
    isolation_status IN ('ISOLATED_NON_OFFICIAL', 'REVIEW_ARCHIVED')
  ),
  notes TEXT,
  received_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rating_definitions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  modality_id TEXT REFERENCES modalities(id) ON DELETE RESTRICT,
  scope TEXT NOT NULL CHECK (scope IN ('ATHLETE', 'TEAM')),
  scale_min REAL,
  scale_max REAL,
  formula_status TEXT NOT NULL DEFAULT 'PENDING_DEFINITION' CHECK (
    formula_status IN ('PENDING_DEFINITION', 'DRAFT', 'APPROVED')
  ),
  rule_version_id TEXT REFERENCES rule_versions(id) ON DELETE RESTRICT,
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rating_snapshots (
  id TEXT PRIMARY KEY,
  definition_id TEXT NOT NULL REFERENCES rating_definitions(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('ATHLETE', 'TEAM')),
  entity_id TEXT NOT NULL,
  season_id TEXT REFERENCES seasons(id) ON DELETE RESTRICT,
  modality_id TEXT REFERENCES modalities(id) ON DELETE RESTRICT,
  value REAL,
  confidence_note TEXT,
  source TEXT NOT NULL DEFAULT 'MANUAL_APPROVED' CHECK (
    source IN ('OFFICIAL_CALCULATION', 'MANUAL_APPROVED')
  ),
  recorded_by TEXT NOT NULL DEFAULT 'system',
  recorded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stat_metric_definitions (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  modality_id TEXT NOT NULL REFERENCES modalities(id) ON DELETE RESTRICT,
  entity_scope TEXT NOT NULL CHECK (entity_scope IN ('ATHLETE', 'TEAM', 'MATCH_PARTICIPANT')),
  unit TEXT NOT NULL,
  data_type TEXT NOT NULL DEFAULT 'INTEGER' CHECK (
    data_type IN ('INTEGER', 'DECIMAL', 'DURATION_MS', 'PERCENTAGE', 'TEXT')
  ),
  aggregation_type TEXT NOT NULL DEFAULT 'SUM' CHECK (
    aggregation_type IN ('SUM', 'AVG', 'MAX', 'MIN', 'LAST', 'NONE')
  ),
  status TEXT NOT NULL DEFAULT 'PENDING_DEFINITION' CHECK (
    status IN ('PENDING_DEFINITION', 'ACTIVE', 'DEPRECATED')
  ),
  description TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS stat_records (
  id TEXT PRIMARY KEY,
  metric_definition_id TEXT NOT NULL REFERENCES stat_metric_definitions(id) ON DELETE RESTRICT,
  match_id TEXT REFERENCES matches(id) ON DELETE RESTRICT,
  season_id TEXT REFERENCES seasons(id) ON DELETE RESTRICT,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('ATHLETE', 'TEAM')),
  entity_id TEXT NOT NULL,
  value_numeric REAL,
  value_text TEXT,
  data_source TEXT NOT NULL DEFAULT 'OFFICIAL_MANUAL' CHECK (
    data_source IN ('OFFICIAL_MANUAL', 'OFFICIAL_IMPORT')
  ),
  recorded_by TEXT NOT NULL DEFAULT 'system',
  recorded_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS entity_audit_log (
  id TEXT PRIMARY KEY,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  action TEXT NOT NULL,
  before_json TEXT,
  after_json TEXT,
  actor TEXT NOT NULL DEFAULT 'api_client',
  source TEXT NOT NULL DEFAULT 'OFFICIAL_API',
  reason TEXT,
  created_at TEXT NOT NULL
);

-- Integrity Trigger: Prevent locking/modifying payload of locked rule versions
CREATE TRIGGER IF NOT EXISTS trg_rule_versions_immutable_when_locked
BEFORE UPDATE ON rule_versions
WHEN OLD.is_locked = 1 AND (
  NEW.title != OLD.title OR
  NEW.version_tag != OLD.version_tag OR
  COALESCE(NEW.rules_payload_json, '') != COALESCE(OLD.rules_payload_json, '') OR
  NEW.is_locked != OLD.is_locked
)
BEGIN
  SELECT RAISE(ABORT, 'RULE_VERSION_LOCKED: crie uma nova versao usando supersedes_version_id');
END;

-- Integrity Trigger: Roster primary position must belong to the same modality as the roster
CREATE TRIGGER IF NOT EXISTS trg_roster_entry_primary_position_modality_insert
BEFORE INSERT ON roster_entries
WHEN NEW.primary_position_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'POSITION_MODALITY_MISMATCH: posicao primaria nao pertence a modalidade do elenco')
  WHERE NOT EXISTS (
    SELECT 1
    FROM rosters r
    JOIN modality_positions p ON p.modality_id = r.modality_id
    WHERE r.id = NEW.roster_id AND p.id = NEW.primary_position_id
  );
END;

CREATE TRIGGER IF NOT EXISTS trg_roster_entry_primary_position_modality_update
BEFORE UPDATE ON roster_entries
WHEN NEW.primary_position_id IS NOT NULL
BEGIN
  SELECT RAISE(ABORT, 'POSITION_MODALITY_MISMATCH: posicao primaria nao pertence a modalidade do elenco')
  WHERE NOT EXISTS (
    SELECT 1
    FROM rosters r
    JOIN modality_positions p ON p.modality_id = r.modality_id
    WHERE r.id = NEW.roster_id AND p.id = NEW.primary_position_id
  );
END;

-- Integrity Trigger: Match modality must match Competition modality
CREATE TRIGGER IF NOT EXISTS trg_match_competition_modality_insert
BEFORE INSERT ON matches
BEGIN
  SELECT RAISE(ABORT, 'MATCH_MODALITY_MISMATCH: modalidade da partida difere da competicao')
  WHERE NOT EXISTS (
    SELECT 1 FROM competitions c
    WHERE c.id = NEW.competition_id AND c.modality_id = NEW.modality_id
  );
END;

-- Integrity Trigger: Prevent deleting official audit trail
CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_delete
BEFORE DELETE ON entity_audit_log
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE: registros de auditoria nao podem ser removidos');
END;

CREATE TRIGGER IF NOT EXISTS trg_audit_log_no_update
BEFORE UPDATE ON entity_audit_log
BEGIN
  SELECT RAISE(ABORT, 'AUDIT_LOG_IMMUTABLE: registros de auditoria nao podem ser alterados');
END;

-- Helpful indexes
CREATE INDEX IF NOT EXISTS idx_teams_status ON teams(status);
CREATE INDEX IF NOT EXISTS idx_people_display_name ON people(display_name);
CREATE INDEX IF NOT EXISTS idx_athletes_status ON athletes(status);
CREATE INDEX IF NOT EXISTS idx_rosters_lookup ON rosters(modality_id, season_id, team_id);
CREATE INDEX IF NOT EXISTS idx_roster_entries_athlete ON roster_entries(athlete_id, is_active);
CREATE INDEX IF NOT EXISTS idx_draft_picks_event_order ON draft_picks(draft_event_id, overall_pick);
CREATE INDEX IF NOT EXISTS idx_competitions_modality_season ON competitions(modality_id, season_id);
CREATE INDEX IF NOT EXISTS idx_matches_comp_stage ON matches(competition_id, stage_id, status);
CREATE INDEX IF NOT EXISTS idx_game_sim_modality ON game_simulation_records(modality_id, received_at);
CREATE INDEX IF NOT EXISTS idx_audit_entity ON entity_audit_log(entity_type, entity_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_created_at ON entity_audit_log(created_at DESC);
`;

export const SECURITY_MIGRATION_VERSION = '1.0.1-security-triggers';

const SECURITY_MIGRATION_SQL = `
CREATE TRIGGER IF NOT EXISTS trg_match_competition_modality_update
BEFORE UPDATE ON matches
WHEN NEW.competition_id != OLD.competition_id OR NEW.modality_id != OLD.modality_id
BEGIN
  SELECT RAISE(ABORT, 'MATCH_MODALITY_MISMATCH: modalidade da partida difere da competicao')
  WHERE NOT EXISTS (
    SELECT 1 FROM competitions c
    WHERE c.id = NEW.competition_id AND c.modality_id = NEW.modality_id
  );
END;
`;

export function initializeSchema(db: KnightDb): void {
  db.exec(SCHEMA_SQL);
  const existing = db
    .prepare('SELECT version FROM schema_migrations WHERE version = ?')
    .get(SCHEMA_VERSION) as { version: string } | undefined;

  if (!existing) {
    db.prepare(
      'INSERT INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)'
    ).run(
      SCHEMA_VERSION,
      'Schema inicial Knight League Core (12 modalidades, 48 equipes, pessoas, atletas, elencos, presidentes, draft 2027, competicoes, partidas multi-formato, ratings/stats e auditoria)',
      new Date().toISOString()
    );
  }

  db.exec(SECURITY_MIGRATION_SQL);
  const existingSec = db
    .prepare('SELECT version FROM schema_migrations WHERE version = ?')
    .get(SECURITY_MIGRATION_VERSION) as { version: string } | undefined;

  if (!existingSec) {
    db.prepare(
      'INSERT INTO schema_migrations (version, description, applied_at) VALUES (?, ?, ?)'
    ).run(
      SECURITY_MIGRATION_VERSION,
      'Migracao aditiva e reversivel: trigger BEFORE UPDATE trg_match_competition_modality_update garantindo consistencia entre partida e competicao',
      new Date().toISOString()
    );
  }
}
