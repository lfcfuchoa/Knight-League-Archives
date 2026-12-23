export interface HealthData {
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

export interface ModalityPosition {
  id: string;
  modality_id: string;
  code: string;
  name: string;
  abbreviation: string;
  slot_order: number;
  is_required: boolean;
  regulation_status: string;
  description: string | null;
}

export interface Modality {
  id: string;
  code: string;
  name: string;
  slug: string;
  category: string;
  description: string | null;
  match_format_type: string;
  match_format_schema: Record<string, unknown> | null;
  roster_min_size: number | null;
  roster_max_size: number | null;
  regulation_status: string;
  engine_status: string;
  active_rule_version_id: string | null;
  is_provisional: boolean;
  display_order: number;
  positions_count?: number;
  rosters_count?: number;
  competitions_count?: number;
  positions?: ModalityPosition[];
  updated_at: string;
}

export interface Team {
  id: string;
  code: string;
  name: string;
  short_name: string;
  slug: string;
  city: string | null;
  country: string | null;
  founded_year: number | null;
  status: string;
  is_official: boolean;
  is_provisional: boolean;
  official_order: number | null;
  notes: string | null;
  president_person_id?: string | null;
  president_name?: string | null;
  president_role_title?: string | null;
  rosters_count?: number;
  updated_at: string;
}

export interface PresidentRecord {
  id: string;
  team_id: string;
  team_code?: string;
  team_name?: string;
  person_id: string;
  full_name: string;
  display_name: string;
  nationality: string | null;
  role_title: string;
  term_start: string;
  term_end: string | null;
  is_current: boolean;
  notes: string | null;
}

export interface Person {
  id: string;
  person_code: string;
  full_name: string;
  display_name: string;
  birth_date: string | null;
  nationality: string | null;
  document_code: string | null;
  status: string;
  is_athlete?: boolean;
  is_current_president?: boolean;
  created_at: string;
}

export interface Athlete {
  id: string;
  person_id: string;
  person_code: string;
  athlete_code: string;
  full_name: string;
  display_name: string;
  birth_date: string | null;
  nationality: string | null;
  status: string;
  draft_eligible: boolean;
  draft_year: number | null;
  dominant_hand_or_side: string | null;
  bio_notes: string | null;
  active_rosters_count?: number;
}

export interface Roster {
  id: string;
  code: string;
  team_id: string;
  team_code: string;
  team_name: string;
  team_short_name?: string;
  modality_id: string;
  modality_code: string;
  modality_name: string;
  season_id: string;
  season_code: string;
  season_name: string;
  season_year?: number;
  name: string;
  status: string;
  min_athletes: number | null;
  max_athletes: number | null;
  active_athletes_count?: number;
  entries?: RosterEntry[];
}

export interface RosterEntry {
  id: string;
  roster_id: string;
  athlete_id: string;
  athlete_code: string;
  athlete_name: string;
  primary_position_id: string | null;
  primary_position_name: string | null;
  primary_position_abbr: string | null;
  jersey_number: number | null;
  squad_role: string;
  is_active: boolean;
  joined_at: string;
}

export interface DraftEvent {
  id: string;
  code: string;
  year: number;
  name: string;
  status: string;
  rounds_count: number | null;
  scheduled_date: string | null;
  notes: string | null;
}

export interface DraftPick {
  id: string;
  draft_event_id: string;
  round_number: number;
  pick_in_round: number;
  overall_pick: number;
  original_team_id: string;
  original_team_code: string;
  original_team_name: string;
  original_team_short: string;
  current_team_id: string;
  current_team_code: string;
  current_team_name: string;
  current_team_short: string;
  selected_athlete_id: string | null;
  selected_athlete_name: string | null;
  athlete_code: string | null;
  status: string;
  was_traded: boolean;
  notes: string | null;
}

export interface Season {
  id: string;
  code: string;
  name: string;
  year: number;
  status: string;
  start_date: string | null;
  end_date: string | null;
  competitions_count?: number;
  rosters_count?: number;
}

export interface CompetitionGroup {
  id: string;
  stage_id: string;
  code: string;
  name: string;
  max_teams: number | null;
  teams: Array<{ id: string; team_id: string; team_code: string; team_name: string; seed: number | null }>;
}

export interface CompetitionStage {
  id: string;
  competition_id: string;
  stage_order: number;
  name: string;
  stage_type: string;
  status: string;
  rules_notes: string | null;
  groups: CompetitionGroup[];
}

export interface Competition {
  id: string;
  code: string;
  name: string;
  modality_id: string;
  modality_code: string;
  modality_name: string;
  season_id: string;
  season_code: string;
  season_name: string;
  format_type: string;
  status: string;
  data_origin: string;
  stages_count?: number;
  matches_count?: number;
  stages?: CompetitionStage[];
  matches?: MatchRecord[];
}

export interface MatchParticipant {
  id: string;
  team_id: string | null;
  team_code: string | null;
  team_name: string | null;
  athlete_id: string | null;
  athlete_name: string | null;
  side_label: string;
  placement: number | null;
  is_winner: boolean | null;
  score_summary: Record<string, unknown> | null;
}

export interface MatchRecord {
  id: string;
  match_code: string;
  competition_id: string;
  competition_name?: string;
  stage_id: string;
  stage_name?: string;
  group_id: string | null;
  group_name?: string | null;
  modality_id: string;
  modality_code?: string;
  modality_name?: string;
  round_label: string | null;
  venue: string | null;
  scheduled_at: string | null;
  status: string;
  match_format_type: string;
  result_payload: Record<string, unknown> | null;
  official_winner_team_id: string | null;
  data_source: string;
  is_official: boolean;
  participants?: MatchParticipant[];
}

export interface GameSandboxRecord {
  id: string;
  external_match_ref: string;
  linked_official_match_id: string | null;
  modality_id: string;
  modality_code: string;
  modality_name: string;
  source_system: string;
  isolation_status: string;
  payload: Record<string, unknown> | null;
  received_at: string;
}

export interface RatingDefinition {
  id: string;
  code: string;
  name: string;
  modality_id: string | null;
  modality_name: string | null;
  scope: string;
  scale_min: number | null;
  scale_max: number | null;
  formula_status: string;
  description: string | null;
  snapshots_count: number;
}

export interface StatMetricDefinition {
  id: string;
  code: string;
  name: string;
  modality_id: string;
  modality_code: string;
  modality_name: string;
  entity_scope: string;
  unit: string;
  data_type: string;
  aggregation_type: string;
  status: string;
  records_count: number;
}

export interface RuleVersion {
  id: string;
  code: string;
  modality_id: string | null;
  modality_code?: string | null;
  modality_name?: string | null;
  version_tag: string;
  title: string;
  summary: string | null;
  status: string;
  effective_from: string | null;
  is_locked: boolean;
  supersedes_version_id: string | null;
  rules_payload: Record<string, unknown> | null;
  created_by: string;
  created_at: string;
}

export interface AuditLogEntry {
  id: string;
  entity_type: string;
  entity_id: string;
  action: string;
  before: unknown;
  after: unknown;
  actor: string;
  source: string;
  reason: string | null;
  created_at: string;
}

export interface DataModelDocs {
  service: string;
  schemaVersion: string;
  summary: string;
  guarantees: string[];
  tables: Array<{ name: string; module: string; description: string; keyColumns: string[] }>;
  endpoints: Array<{ method: string; path: string; module: string; summary: string }>;
}
