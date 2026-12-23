import { Router } from 'express';
import { SCHEMA_VERSION } from '../db/schema.ts';

export const DATA_MODEL_DOCS = {
  service: 'Knight League Core',
  schemaVersion: SCHEMA_VERSION,
  summary:
    'Banco de dados relacional SQLite (WAL + FOREIGN KEYS) projetado para armazenar dados oficiais do ecossistema Knight League com trilha de auditoria imutavel, versionamento de regras e isolamento rigoroso contra sobrescritas do Knight League Game.',
  guarantees: [
    'As 12 modalidades possuem formatos de partida independentes (match_format_type + schema JSON flexivel).',
    'Nenhuma engine de simulacao esta implementada nesta fase (engine_status = NOT_IMPLEMENTED).',
    'Zero estatisticas, ratings ou resultados inventados no seed inicial.',
    'Resultados do Knight League Game sao bloqueados nos endpoints oficiais (HTTP 403) e isolados na tabela game_simulation_records.',
    'Posicoes de elenco sao validadas por trigger para garantir pertencimento a mesma modalidade.',
    'Cada equipe pode ter no maximo 1 presidente ativo simultaneamente, preservando todo o historico de mandatos.',
    'Versoes de regras travadas (is_locked = 1) sao imutaveis no banco; alteracoes exigem nova versao com supersedes_version_id.',
  ],
  tables: [
    {
      name: 'modalities',
      module: 'Modalidades',
      description: 'Cadastro oficial das 12 modalidades esportivas com formato heterogeneo de partida e status de regulamento.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'match_format_type', 'match_format_schema_json', 'regulation_status', 'engine_status'],
    },
    {
      name: 'modality_positions',
      module: 'Modalidades & Elencos',
      description: 'Catalogo de posicoes especificas por modalidade.',
      keyColumns: ['id (PK)', 'modality_id (FK)', 'code', 'abbreviation', 'is_required'],
    },
    {
      name: 'teams',
      module: 'Equipes',
      description: 'Cadastro das 48 equipes oficiais da Knight League.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'slug (UNIQUE)', 'official_order', 'is_official', 'status'],
    },
    {
      name: 'people',
      module: 'Pessoas & Atletas',
      description: 'Identidade base separada de papeis esportivos ou administrativos (atletas, presidentes).',
      keyColumns: ['id (PK)', 'person_code (UNIQUE)', 'full_name', 'display_name', 'document_code (UNIQUE)'],
    },
    {
      name: 'athletes',
      module: 'Pessoas & Atletas',
      description: 'Perfil esportivo 1:1 com people, elegibilidade para Draft e status contratual.',
      keyColumns: ['id (PK)', 'person_id (UNIQUE FK)', 'athlete_code (UNIQUE)', 'draft_eligible', 'draft_year'],
    },
    {
      name: 'team_presidents',
      module: 'Presidentes',
      description: 'Vinculo historico de presidencia por equipe com indice unico garantindo 1 mandato ativo por equipe.',
      keyColumns: ['id (PK)', 'team_id (FK)', 'person_id (FK)', 'term_start', 'term_end', 'is_current'],
    },
    {
      name: 'rosters',
      module: 'Elencos',
      description: 'Elenco unico por equipe, modalidade e temporada.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'team_id (FK)', 'modality_id (FK)', 'season_id (FK)', 'status'],
    },
    {
      name: 'roster_entries',
      module: 'Elencos',
      description: 'Vinculo do atleta no elenco com posicoes validadas por trigger contra a modalidade.',
      keyColumns: ['id (PK)', 'roster_id (FK)', 'athlete_id (FK)', 'primary_position_id (FK)', 'squad_role', 'is_active'],
    },
    {
      name: 'draft_events',
      module: 'Draft',
      description: 'Eventos anuais de Draft (incluindo Draft 2027 com status ORDER_PENDING).',
      keyColumns: ['id (PK)', 'year (UNIQUE)', 'status', 'rounds_count', 'rule_version_id (FK)'],
    },
    {
      name: 'draft_picks',
      module: 'Draft',
      description: 'Ordem das escolhas preservando original_team_id e current_team_id em trades.',
      keyColumns: ['id (PK)', 'draft_event_id (FK)', 'overall_pick', 'original_team_id (FK)', 'current_team_id (FK)', 'selected_athlete_id (FK)'],
    },
    {
      name: 'seasons',
      module: 'Competicoes',
      description: 'Temporadas oficiais (ex.: S2027 planejada).',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'year (UNIQUE)', 'status'],
    },
    {
      name: 'competitions',
      module: 'Competicoes',
      description: 'Competicoes oficiais vinculadas a uma modalidade, temporada e versao de regras.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'modality_id (FK)', 'season_id (FK)', 'format_type', 'data_origin'],
    },
    {
      name: 'competition_stages',
      module: 'Competicoes',
      description: 'Fases de competicao (grupos, liga, mata-mata, suico, baterias, final).',
      keyColumns: ['id (PK)', 'competition_id (FK)', 'stage_order', 'stage_type'],
    },
    {
      name: 'competition_groups',
      module: 'Competicoes',
      description: 'Grupos dentro de uma fase e regras opcionais de classificacao.',
      keyColumns: ['id (PK)', 'stage_id (FK)', 'code', 'max_teams', 'standings_rule_json'],
    },
    {
      name: 'group_teams',
      module: 'Competicoes',
      description: 'Equipes inscritas em cada grupo com seed opcional.',
      keyColumns: ['id (PK)', 'group_id (FK)', 'team_id (FK)', 'seed'],
    },
    {
      name: 'matches',
      module: 'Partidas',
      description: 'Partidas oficiais multi-formato com payload flexivel e origem restrita a OFFICIAL_MANUAL/OFFICIAL_IMPORT.',
      keyColumns: ['id (PK)', 'match_code (UNIQUE)', 'competition_id (FK)', 'match_format_type', 'result_payload_json', 'data_source', 'is_official'],
    },
    {
      name: 'match_participants',
      module: 'Partidas',
      description: 'Participantes (equipes ou atletas) suportando 1v1, equipe vs equipe ou provas com N participantes.',
      keyColumns: ['id (PK)', 'match_id (FK)', 'team_id (FK)', 'athlete_id (FK)', 'side_label', 'placement', 'score_summary_json'],
    },
    {
      name: 'game_simulation_records',
      module: 'Isolamento Game',
      description: 'Tabela sandbox estritamente separada para dados oriundos do Knight League Game.',
      keyColumns: ['id (PK)', 'external_match_ref', 'linked_official_match_id (FK)', 'isolation_status', 'payload_json'],
    },
    {
      name: 'rating_definitions',
      module: 'Ratings & Stats',
      description: 'Especificacao de escalas e formulas de rating (pendentes de definicao).',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'scope', 'formula_status', 'scale_min', 'scale_max'],
    },
    {
      name: 'rating_snapshots',
      module: 'Ratings & Stats',
      description: 'Historico de snapshots oficiais de rating.',
      keyColumns: ['id (PK)', 'definition_id (FK)', 'entity_type', 'entity_id', 'value', 'source'],
    },
    {
      name: 'stat_metric_definitions',
      module: 'Ratings & Stats',
      description: 'Catalogo de metricas estatisticas por modalidade.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'modality_id (FK)', 'unit', 'data_type', 'aggregation_type'],
    },
    {
      name: 'stat_records',
      module: 'Ratings & Stats',
      description: 'Registros oficiais de estatisticas (zero valores ficticios semeados).',
      keyColumns: ['id (PK)', 'metric_definition_id (FK)', 'entity_type', 'entity_id', 'value_numeric', 'data_source'],
    },
    {
      name: 'rule_versions',
      module: 'Governanca',
      description: 'Versionamento imutavel de regulamentos com cadeia supersedes_version_id.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'version_tag', 'status', 'is_locked', 'supersedes_version_id (FK)'],
    },
    {
      name: 'entity_audit_log',
      module: 'Governanca',
      description: 'Trilha imutavel de alteracoes e tentativas bloqueadas (protegida por triggers anti-UPDATE/DELETE).',
      keyColumns: ['id (PK)', 'entity_type', 'entity_id', 'action', 'before_json', 'after_json', 'created_at'],
    },
  ],
  endpoints: [
    { method: 'GET', path: '/api/v1/health', module: 'Core', summary: 'Estado da API e contagens reais do banco' },
    { method: 'GET', path: '/api/v1/modalities', module: 'Modalidades', summary: 'Lista as 12 modalidades e contagens' },
    { method: 'PATCH', path: '/api/v1/modalities/:id', module: 'Modalidades', summary: 'Atualiza modalidade, formato e status' },
    { method: 'POST', path: '/api/v1/modalities/:id/positions', module: 'Modalidades', summary: 'Cadastra posicao especifica da modalidade' },
    { method: 'GET', path: '/api/v1/teams', module: 'Equipes', summary: 'Lista e filtra as 48 equipes oficiais' },
    { method: 'POST', path: '/api/v1/teams', module: 'Equipes', summary: 'Cadastra nova equipe' },
    { method: 'PATCH', path: '/api/v1/teams/:id', module: 'Equipes', summary: 'Atualiza dados da equipe' },
    { method: 'GET', path: '/api/v1/presidents', module: 'Presidentes', summary: 'Consulta presidentes atuais ou historico completo' },
    { method: 'POST', path: '/api/v1/presidents/assign', module: 'Presidentes', summary: 'Nomeia ou sucede presidente preservando mandato anterior' },
    { method: 'GET', path: '/api/v1/people', module: 'Pessoas', summary: 'Lista pessoas base cadastradas' },
    { method: 'POST', path: '/api/v1/people', module: 'Pessoas', summary: 'Cadastra nova pessoa' },
    { method: 'GET', path: '/api/v1/athletes', module: 'Atletas', summary: 'Lista atletas vinculados a pessoas' },
    { method: 'POST', path: '/api/v1/athletes', module: 'Atletas', summary: 'Cadastra atleta (com ou sem nova pessoa atomica)' },
    { method: 'GET', path: '/api/v1/rosters', module: 'Elencos', summary: 'Lista elencos por equipe, modalidade e temporada' },
    { method: 'POST', path: '/api/v1/rosters', module: 'Elencos', summary: 'Cria elenco oficial' },
    { method: 'POST', path: '/api/v1/rosters/:id/entries', module: 'Elencos', summary: 'Vincula atleta validando posicao e duplicidade' },
    { method: 'GET', path: '/api/v1/draft/2027', module: 'Draft', summary: 'Consulta o Draft 2027 e as 48 escolhas da ordem' },
    { method: 'POST', path: '/api/v1/draft/2027/swap', module: 'Draft', summary: 'Permuta posse entre duas escolhas do Draft' },
    { method: 'PATCH', path: '/api/v1/draft/picks/:pickId', module: 'Draft', summary: 'Registra trade ou selecao de atleta em uma pick' },
    { method: 'GET', path: '/api/v1/seasons', module: 'Competicoes', summary: 'Lista temporadas cadastradas' },
    { method: 'GET', path: '/api/v1/competitions', module: 'Competicoes', summary: 'Lista competicoes oficiais' },
    { method: 'POST', path: '/api/v1/competitions', module: 'Competicoes', summary: 'Cadastra nova competicao' },
    { method: 'POST', path: '/api/v1/competitions/:id/stages', module: 'Competicoes', summary: 'Adiciona fase a competicao' },
    { method: 'POST', path: '/api/v1/competitions/stages/:stageId/groups', module: 'Competicoes', summary: 'Adiciona grupo a uma fase' },
    { method: 'GET', path: '/api/v1/matches', module: 'Partidas', summary: 'Lista partidas multi-formato e participantes' },
    { method: 'POST', path: '/api/v1/matches', module: 'Partidas', summary: 'Agenda partida oficial (bloqueia origem game)' },
    { method: 'POST', path: '/api/v1/matches/:id/result', module: 'Partidas', summary: 'Registra resultado oficial (HTTP 403 se origem game)' },
    { method: 'GET', path: '/api/v1/game-isolation/records', module: 'Isolamento Game', summary: 'Consulta registros isolados e tentativas bloqueadas' },
    { method: 'POST', path: '/api/v1/game-isolation/records', module: 'Isolamento Game', summary: 'Recebe simulacao do jogo em tabela separada' },
    { method: 'GET', path: '/api/v1/ratings-stats/ratings/definitions', module: 'Ratings & Stats', summary: 'Lista definicoes de ratings' },
    { method: 'GET', path: '/api/v1/ratings-stats/stats/definitions', module: 'Ratings & Stats', summary: 'Lista definicoes de metricas estatisticas' },
    { method: 'GET', path: '/api/v1/rules', module: 'Governanca', summary: 'Lista versoes de regras e status de travamento' },
    { method: 'POST', path: '/api/v1/rules', module: 'Governanca', summary: 'Cria nova versao encadeada por supersedes_version_id' },
    { method: 'GET', path: '/api/v1/rules/audit-log', module: 'Governanca', summary: 'Consulta trilha de auditoria imutavel' },
  ],
};

export function createDocsRouter(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(DATA_MODEL_DOCS);
  });
  return router;
}
