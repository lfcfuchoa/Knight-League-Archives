/**
 * DTOs derivados estritamente de docs/openapi.yaml (Missao 02.6).
 * Nao inventa campos, enums, classificacoes, cores/logos ou vinculos
 * QUALIFIER / MAJOR / THE CROWN (pendentes: C11-C15).
 */

export type CoreListEnvelope<T> = {
  data: T[];
  total: number;
};

export type CoreItemEnvelope<T> = {
  data: T;
};

export type CoreErrorEnvelope = {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
};

export type JsonObjectNullable = Record<string, unknown> | null;
export type RawSqliteFlag = 0 | 1;

export type MatchFormat =
  | 'CUSTOM_PENDING'
  | 'TIME_BASED_GOALS'
  | 'SETS_BASED'
  | 'POINTS_RANKING'
  | 'ROUNDS_BASED'
  | 'MULTI_HEAT'
  | 'HEAD_TO_HEAD_BOARD'
  | 'OBJECTIVE_BASED';

export type RegulationStatus = 'PENDING' | 'DRAFT' | 'UNDER_REVIEW' | 'APPROVED' | 'LOCKED';
export type EngineStatus = 'NOT_IMPLEMENTED' | 'SPEC_PENDING';
export type RuleVersionStatus = 'PENDING' | 'DRAFT' | 'UNDER_REVIEW' | 'ACTIVE' | 'SUPERSEDED' | 'ARCHIVED';
export type TeamStatus = 'ACTIVE' | 'PENDING_SETUP' | 'SUSPENDED' | 'INACTIVE';
export type PersonStatus = 'ACTIVE' | 'INACTIVE' | 'ARCHIVED';
export type AthleteStatus = 'FREE_AGENT' | 'CONTRACTED' | 'DRAFT_PROSPECT' | 'INACTIVE' | 'RETIRED';
export type RosterStatus = 'DRAFT' | 'SUBMITTED' | 'APPROVED' | 'LOCKED';
export type SquadRole = 'STARTER' | 'RESERVE' | 'CAPTAIN' | 'WILDCARD' | 'DEVELOPMENT' | 'UNASSIGNED';
export type DraftEventStatus = 'PLANNED' | 'ORDER_PENDING' | 'ORDER_CONFIRMED' | 'IN_PROGRESS' | 'COMPLETED';
export type DraftPickStatus = 'OPEN' | 'ASSIGNED' | 'TRADED' | 'LOCKED';
export type SeasonStatus = 'PLANNED' | 'ACTIVE' | 'ARCHIVED';
export type CompetitionFormat =
  | 'PENDING_REGULATION'
  | 'LEAGUE'
  | 'GROUPS_AND_KNOCKOUT'
  | 'KNOCKOUT'
  | 'SWISS'
  | 'CIRCUIT'
  | 'CUSTOM_MULTI_STAGE';
export type CompetitionStatus = 'DRAFT' | 'PENDING_REGULATION' | 'SCHEDULED' | 'IN_PROGRESS' | 'COMPLETED' | 'CANCELLED';
export type MatchStatus = 'SCHEDULED' | 'LIVE' | 'COMPLETED' | 'POSTPONED' | 'CANCELLED' | 'AWARDED';
export type OfficialDataSource = 'OFFICIAL_MANUAL' | 'OFFICIAL_IMPORT';
export type RatingScope = 'ATHLETE' | 'TEAM';
export type StatEntityScope = 'ATHLETE' | 'TEAM' | 'MATCH_PARTICIPANT'; // C11: stat_records aceita apenas ATHLETE|TEAM

export interface CoreHealthDto {
  service: string;
  schemaVersion: string;
  databaseEngine: string;
  status: string;
  timestamp: string;
  guards: {
    simulationEnginesImplemented: boolean;
    gameResultsCanOverwriteOfficial: boolean;
    pendingRegulationsLocked: boolean;
    blockedGameWriteAttempts: number;
  };
  counts: {
    modalities: number;
    pendingModalities: number;
    teams: number;
    assignedPresidents: number;
    people: number;
    athletes: number;
    rosters: number;
    rosterEntries: number;
    seasons: number;
    draftEvents: number;
    draftPicks: number;
    competitions: number;
    competitionStages: number;
    competitionGroups: number;
    matches: number;
    gameSandboxRecords: number;
    ratingDefinitions: number;
    ratingSnapshots: number;
    statMetricDefinitions: number;
    statRecords: number;
    ruleVersions: number;
    auditLogs: number;
  };
}

export interface CoreModalityDto {
  id: string;
  code: string;
  name: string;
  slug: string;
  category: string;
  description: string | null;
  match_format_type: MatchFormat;
  match_format_schema_json: string | null;
  match_format_schema: JsonObjectNullable;
  roster_min_size: number | null;
  roster_max_size: number | null;
  regulation_status: RegulationStatus;
  engine_status: EngineStatus;
  active_rule_version_id: string | null;
  is_provisional: boolean;
  display_order: number;
  created_at: string;
  updated_at: string;
  positions_count?: number;
  rosters_count?: number;
  competitions_count?: number;
}

export interface CoreTeamDto {
  id: string;
  code: string;
  name: string;
  short_name: string;
  slug: string;
  city: string | null;
  country: string | null;
  founded_year: number | null;
  status: TeamStatus;
  is_official: boolean;
  is_provisional: boolean;
  official_order: number | null;
  notes: string | null;
  metadata_json: string | null;
  metadata: JsonObjectNullable;
  created_at: string;
  updated_at: string;
  president_person_id?: string | null;
  president_name?: string | null;
  president_role_title?: string | null;
  rosters_count?: number;
}

/** C14: /people retorna document_code e birth_date — restrito ate politica oficial de privacidade. */
export interface CorePersonDetailDto {
  id: string;
  person_code: string;
  full_name: string;
  display_name: string;
  birth_date: string | null;
  nationality: string | null;
  document_code: string | null;
  status: PersonStatus;
  is_provisional: boolean;
  metadata_json: string | null;
  metadata: JsonObjectNullable;
  created_at: string;
  updated_at: string;
  athlete_profile: {
    id: string;
    person_id: string;
    athlete_code: string;
    status: AthleteStatus;
    /** C07: retornado bruto (0|1) do SQLite em GET /people/:id */
    draft_eligible: RawSqliteFlag;
    draft_year: number | null;
    dominant_hand_or_side: string | null;
    bio_notes: string | null;
    created_at: string;
    updated_at: string;
  } | null;
  presidencies: Array<{
    id: string;
    team_id: string;
    person_id: string;
    role_title: string;
    term_start: string;
    term_end: string | null;
    /** C07: retornado bruto (0|1) do SQLite em GET /people/:id */
    is_current: RawSqliteFlag;
    notes: string | null;
    created_at: string;
    updated_at: string;
    team_code: string;
    team_name: string;
  }>;
}

export interface CoreAthleteListItemDto {
  id: string;
  person_id: string;
  athlete_code: string;
  status: AthleteStatus;
  draft_eligible: boolean;
  draft_year: number | null;
  dominant_hand_or_side: string | null;
  bio_notes: string | null;
  created_at: string;
  updated_at: string;
  person_code: string;
  full_name: string;
  display_name: string;
  birth_date: string | null;
  nationality: string | null;
  active_rosters_count: number;
}

export interface CoreAthleteDetailDto {
  id: string;
  person_id: string;
  athlete_code: string;
  status: AthleteStatus;
  draft_eligible: boolean;
  draft_year: number | null;
  dominant_hand_or_side: string | null;
  bio_notes: string | null;
  created_at: string;
  updated_at: string;
  person_code: string;
  full_name: string;
  display_name: string;
  birth_date: string | null;
  nationality: string | null;
  person_status: PersonStatus;
  roster_history: Array<{
    id: string;
    roster_id: string;
    athlete_id: string;
    primary_position_id: string | null;
    secondary_position_id: string | null;
    jersey_number: number | null;
    squad_role: SquadRole;
    joined_at: string;
    left_at: string | null;
    /** C07: retornado bruto (0|1) do SQLite em GET /athletes/:id */
    is_active: RawSqliteFlag;
    notes: string | null;
    created_at: string;
    updated_at: string;
    roster_name: string;
    team_code: string;
    team_name: string;
    modality_code: string;
    modality_name: string;
    season_year: number;
    primary_position_name: string | null;
    primary_position_abbr: string | null;
  }>;
  rating_snapshots: Array<{
    id: string;
    definition_id: string;
    entity_type: RatingScope;
    entity_id: string;
    season_id: string | null;
    modality_id: string | null;
    value: number | null;
    confidence_note: string | null;
    source: 'OFFICIAL_CALCULATION' | 'MANUAL_APPROVED';
    recorded_by: string;
    recorded_at: string;
    definition_code: string;
    definition_name: string;
  }>;
}

export interface CoreRosterListItemDto {
  id: string;
  code: string;
  team_id: string;
  modality_id: string;
  season_id: string;
  name: string;
  status: RosterStatus;
  min_athletes: number | null;
  max_athletes: number | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  team_code: string;
  team_name: string;
  team_short_name: string;
  modality_code: string;
  modality_name: string;
  season_code: string;
  season_name: string;
  season_year: number;
  active_athletes_count: number;
}

export interface CoreDraftEventDto {
  id: string;
  code: string;
  year: number;
  name: string;
  status: DraftEventStatus;
  rounds_count: number | null;
  modality_id: string | null;
  rule_version_id: string | null;
  scheduled_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

export interface CoreDraftPickEnrichedDto {
  id: string;
  draft_event_id: string;
  round_number: number;
  pick_in_round: number;
  overall_pick: number;
  original_team_id: string;
  current_team_id: string;
  selected_athlete_id: string | null;
  status: DraftPickStatus;
  notes: string | null;
  updated_at: string;
  original_team_code: string;
  original_team_name: string;
  original_team_short: string;
  current_team_code: string;
  current_team_name: string;
  current_team_short: string;
  athlete_code: string | null;
  selected_athlete_name: string | null;
  was_traded: boolean;
}

export interface CoreDraftByYearDto {
  event: CoreDraftEventDto;
  picks: CoreDraftPickEnrichedDto[];
  total_picks: number;
}

export interface CoreSeasonListItemDto {
  id: string;
  code: string;
  name: string;
  year: number;
  status: SeasonStatus;
  start_date: string | null;
  end_date: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  competitions_count: number;
  rosters_count: number;
}

export interface CoreCompetitionListItemDto {
  id: string;
  code: string;
  name: string;
  modality_id: string;
  season_id: string;
  rule_version_id: string | null;
  format_type: CompetitionFormat;
  status: CompetitionStatus;
  data_origin: 'OFFICIAL_REGISTRY' | 'IMPORTED_VERIFIED';
  description: string | null;
  start_date: string | null;
  end_date: string | null;
  created_at: string;
  updated_at: string;
  modality_code: string;
  modality_name: string;
  modality_match_format: MatchFormat;
  season_code: string;
  season_name: string;
  season_year: number;
  rule_version_tag: string | null;
  stages_count: number;
  matches_count: number;
}

export interface CoreMatchListItemDto {
  id: string;
  match_code: string;
  competition_id: string;
  stage_id: string;
  group_id: string | null;
  modality_id: string;
  rule_version_id: string | null;
  round_label: string | null;
  venue: string | null;
  scheduled_at: string | null;
  status: MatchStatus;
  match_format_type: MatchFormat;
  result_payload_json: string | null;
  result_payload: JsonObjectNullable;
  official_winner_team_id: string | null;
  data_source: OfficialDataSource;
  is_official: boolean;
  notes: string | null;
  created_at: string;
  updated_at: string;
  competition_code: string;
  competition_name: string;
  stage_name: string;
  group_name: string | null;
  modality_code: string;
  modality_name: string;
  participants: Array<{
    id: string;
    match_id: string;
    team_id: string | null;
    athlete_id: string | null;
    side_label: string;
    score_summary_json: string | null;
    score_summary: JsonObjectNullable;
    placement: number | null;
    is_winner: boolean | null;
    created_at: string;
    team_code: string | null;
    team_name: string | null;
    team_short: string | null;
    athlete_name: string | null;
  }>;
}

export interface CoreRatingDefinitionListItemDto {
  id: string;
  code: string;
  name: string;
  modality_id: string | null;
  scope: RatingScope;
  scale_min: number | null;
  scale_max: number | null;
  formula_status: 'PENDING_DEFINITION' | 'DRAFT' | 'APPROVED';
  rule_version_id: string | null;
  description: string | null;
  created_at: string;
  updated_at: string;
  modality_code: string | null;
  modality_name: string | null;
  snapshots_count: number;
}

export interface CoreStatDefinitionListItemDto {
  id: string;
  code: string;
  name: string;
  modality_id: string;
  entity_scope: StatEntityScope;
  unit: string;
  data_type: 'INTEGER' | 'DECIMAL' | 'DURATION_MS' | 'PERCENTAGE' | 'TEXT';
  aggregation_type: 'SUM' | 'AVG' | 'MAX' | 'MIN' | 'LAST' | 'NONE';
  status: 'PENDING_DEFINITION' | 'ACTIVE' | 'DEPRECATED';
  description: string | null;
  created_at: string;
  updated_at: string;
  modality_code: string;
  modality_name: string;
  records_count: number;
}

export interface CoreRuleVersionListItemDto {
  id: string;
  code: string;
  modality_id: string | null;
  competition_id: string | null;
  version_tag: string;
  title: string;
  summary: string | null;
  status: RuleVersionStatus;
  effective_from: string | null;
  effective_to: string | null;
  rules_payload_json: string | null;
  rules_payload: JsonObjectNullable;
  is_locked: boolean;
  supersedes_version_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
  modality_code: string | null;
  modality_name: string | null;
}

/** C08: blockedAttempts[] nao contem `before` parseado. */
export interface CoreGameIsolationResponseDto {
  policy: {
    officialWriteAllowed: boolean;
    isolationMode: string;
    description: string;
  };
  data: Array<{
    id: string;
    external_match_ref: string;
    linked_official_match_id: string | null;
    modality_id: string;
    source_system: string;
    payload_json: string;
    payload: JsonObjectNullable;
    isolation_status: 'ISOLATED_NON_OFFICIAL' | 'REVIEW_ARCHIVED';
    notes: string | null;
    received_at: string;
    modality_code: string;
    modality_name: string;
  }>;
  blockedAttempts: Array<{
    id: string;
    entity_type: string;
    entity_id: string;
    action: string;
    before_json: string | null;
    after_json: string | null;
    after: JsonObjectNullable;
    actor: string;
    source: string;
    reason: string | null;
    created_at: string;
  }>;
}

export type CoreQueryState<T> =
  | { status: 'awaiting-contract' }
  | { status: 'loading' }
  | { status: 'empty' }
  | { status: 'authentication'; message?: string }
  | { status: 'error'; message: string; code?: string }
  | { status: 'ready'; data: T };
