import { Router } from 'express';
import { SCHEMA_VERSION } from '../db/schema.ts';

export const DATA_MODEL_DOCS = {
  service: 'Knight League Core',
  schemaVersion: SCHEMA_VERSION,
  summary:
    'Banco de dados relacional SQLite (WAL + FOREIGN KEYS, 25 tabelas: 24 de dominio + schema_migrations) com API REST modular em /api/v1 (15 modulos, 43 caminhos, 65 operacoes), trilha de auditoria imutavel, versionamento de regras e isolamento entre Campeonato e Knight League Game.',
  guarantees: [
    'As 12 modalidades possuem formatos de partida independentes (match_format_type + schema JSON flexivel).',
    'Nenhuma engine de simulacao esta implementada nesta fase (engine_status = NOT_IMPLEMENTED).',
    'Zero estatisticas, ratings ou resultados inventados no seed inicial.',
    'Resultados do Knight League Game sao bloqueados nos endpoints oficiais quando a origem e identificada (HTTP 403) e isolados na tabela game_simulation_records. Protecao definitiva contra omissao de header depende de autenticacao/RBAC (pendente).',
    'Posicoes de elenco primarias sao validadas por trigger para garantir pertencimento a mesma modalidade; posicoes secundarias sao validadas na camada de aplicacao.',
    'Cada equipe pode ter no maximo 1 presidente ativo simultaneamente, preservando todo o historico de mandatos.',
    'Versoes de regras travadas (is_locked = 1) sao imutaveis no banco nos campos title, version_tag, rules_payload_json e is_locked; alteracoes estruturais exigem nova versao com supersedes_version_id.',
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
      module: 'Modalidades',
      description: 'Catalogo de posicoes especificas por modalidade.',
      keyColumns: ['id (PK)', 'modality_id (FK)', 'code', 'abbreviation', 'is_required'],
    },
    {
      name: 'teams',
      module: 'Equipes',
      description: 'Cadastro das 48 equipes oficiais da Knight League (cores/logos oficiais pendentes de definicao).',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'slug (UNIQUE)', 'official_order', 'is_official', 'status'],
    },
    {
      name: 'people',
      module: 'Pessoas',
      description: 'Identidade base separada de papeis esportivos ou administrativos (atletas, presidentes). Contem dados pessoais sensiveis (document_code, birth_date).',
      keyColumns: ['id (PK)', 'person_code (UNIQUE)', 'full_name', 'display_name', 'document_code (UNIQUE)'],
    },
    {
      name: 'athletes',
      module: 'Atletas',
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
      description: 'Vinculo do atleta no elenco com posicoes validadas contra a modalidade.',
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
      module: 'Temporadas',
      description: 'Temporadas oficiais (ex.: S2027 planejada). code e year imutaveis apos criacao.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'year (UNIQUE)', 'status'],
    },
    {
      name: 'competitions',
      module: 'Competições',
      description: 'Competicoes oficiais vinculadas a modalidade, temporada e versao de regras. code, modality_id e season_id imutaveis apos criacao.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'modality_id (FK)', 'season_id (FK)', 'format_type', 'data_origin'],
    },
    {
      name: 'competition_stages',
      module: 'Competições',
      description: 'Fases de competicao (grupos, liga, mata-mata, suico, baterias, final).',
      keyColumns: ['id (PK)', 'competition_id (FK)', 'stage_order', 'stage_type'],
    },
    {
      name: 'competition_groups',
      module: 'Competições',
      description: 'Grupos dentro de uma fase e regras opcionais de classificacao em JSON livre.',
      keyColumns: ['id (PK)', 'stage_id (FK)', 'code', 'max_teams', 'standings_rule_json'],
    },
    {
      name: 'group_teams',
      module: 'Competições',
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
      module: 'Ratings & Estatísticas',
      description: 'Especificacao de escalas e formulas de rating (pendentes de definicao).',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'scope', 'formula_status', 'scale_min', 'scale_max'],
    },
    {
      name: 'rating_snapshots',
      module: 'Ratings & Estatísticas',
      description: 'Historico de snapshots oficiais de rating (entity_id polimorfico sem FK).',
      keyColumns: ['id (PK)', 'definition_id (FK)', 'entity_type', 'entity_id', 'value', 'source'],
    },
    {
      name: 'stat_metric_definitions',
      module: 'Ratings & Estatísticas',
      description: 'Catalogo de metricas estatisticas por modalidade (inclui MATCH_PARTICIPANT, divergente de stat_records).',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'modality_id (FK)', 'entity_scope', 'unit', 'data_type', 'aggregation_type'],
    },
    {
      name: 'stat_records',
      module: 'Ratings & Estatísticas',
      description: 'Registros oficiais de estatisticas (aceita apenas ATHLETE ou TEAM; zero valores ficticios semeados).',
      keyColumns: ['id (PK)', 'metric_definition_id (FK)', 'entity_type', 'entity_id', 'value_numeric', 'data_source'],
    },
    {
      name: 'rule_versions',
      module: 'Regras & Auditoria',
      description: 'Versionamento imutavel de regulamentos com cadeia supersedes_version_id.',
      keyColumns: ['id (PK)', 'code (UNIQUE)', 'version_tag', 'status', 'is_locked', 'supersedes_version_id (FK)'],
    },
    {
      name: 'entity_audit_log',
      module: 'Regras & Auditoria',
      description: 'Trilha imutavel de alteracoes e tentativas bloqueadas (protegida por triggers anti-UPDATE/DELETE).',
      keyColumns: ['id (PK)', 'entity_type', 'entity_id', 'action', 'before_json', 'after_json', 'created_at'],
    },
  ],
  endpoints: [
    // Saúde (1)
    { method: 'GET', path: '/api/v1/health', module: 'Saúde', summary: 'Estado da API, flags de protecao e contagens reais do banco' },
    // Documentação (1)
    { method: 'GET', path: '/api/v1/docs', module: 'Documentação', summary: 'Catalogo estruturado do modelo de dados e das 65 rotas' },
    // Modalidades (7)
    { method: 'GET', path: '/api/v1/modalities', module: 'Modalidades', summary: 'Lista as 12 modalidades e contagens agregadas' },
    { method: 'GET', path: '/api/v1/modalities/:id', module: 'Modalidades', summary: 'Detalha modalidade por id ou code incluindo posicoes' },
    { method: 'PATCH', path: '/api/v1/modalities/:id', module: 'Modalidades', summary: 'Atualiza modalidade, formato, limites e status' },
    { method: 'GET', path: '/api/v1/modalities/:id/positions', module: 'Modalidades', summary: 'Lista posicoes cadastradas para a modalidade' },
    { method: 'POST', path: '/api/v1/modalities/:id/positions', module: 'Modalidades', summary: 'Cadastra posicao especifica da modalidade' },
    { method: 'PATCH', path: '/api/v1/modalities/:id/positions/:posId', module: 'Modalidades', summary: 'Atualiza posicao existente da modalidade' },
    { method: 'DELETE', path: '/api/v1/modalities/:id/positions/:posId', module: 'Modalidades', summary: 'Remove posicao sem vinculos em roster_entries' },
    // Equipes (6)
    { method: 'GET', path: '/api/v1/teams', module: 'Equipes', summary: 'Lista e filtra equipes oficiais com presidente atual' },
    { method: 'POST', path: '/api/v1/teams', module: 'Equipes', summary: 'Cadastra nova equipe' },
    { method: 'GET', path: '/api/v1/teams/:id', module: 'Equipes', summary: 'Detalha equipe por id, code ou slug com historico' },
    { method: 'PATCH', path: '/api/v1/teams/:id', module: 'Equipes', summary: 'Atualiza dados da equipe' },
    { method: 'GET', path: '/api/v1/teams/:id/presidents', module: 'Equipes', summary: 'Lista historico de presidencias da equipe' },
    { method: 'GET', path: '/api/v1/teams/:id/rosters', module: 'Equipes', summary: 'Lista elencos da equipe' },
    // Pessoas (4)
    { method: 'GET', path: '/api/v1/people', module: 'Pessoas', summary: 'Lista pessoas base cadastradas (inclui document_code; politica pendente)' },
    { method: 'POST', path: '/api/v1/people', module: 'Pessoas', summary: 'Cadastra nova pessoa' },
    { method: 'GET', path: '/api/v1/people/:id', module: 'Pessoas', summary: 'Detalha pessoa por id ou person_code com perfil e presidencias' },
    { method: 'PATCH', path: '/api/v1/people/:id', module: 'Pessoas', summary: 'Atualiza dados da pessoa' },
    // Atletas (4)
    { method: 'GET', path: '/api/v1/athletes', module: 'Atletas', summary: 'Lista e filtra atletas vinculados a pessoas' },
    { method: 'POST', path: '/api/v1/athletes', module: 'Atletas', summary: 'Cadastra atleta (com person_id ou person inline atomico)' },
    { method: 'GET', path: '/api/v1/athletes/:id', module: 'Atletas', summary: 'Detalha atleta com historico de elencos e rating_snapshots' },
    { method: 'PATCH', path: '/api/v1/athletes/:id', module: 'Atletas', summary: 'Atualiza status, elegibilidade e notas do atleta' },
    // Elencos (6)
    { method: 'GET', path: '/api/v1/rosters', module: 'Elencos', summary: 'Lista elencos por equipe, modalidade e temporada' },
    { method: 'POST', path: '/api/v1/rosters', module: 'Elencos', summary: 'Cria elenco oficial' },
    { method: 'GET', path: '/api/v1/rosters/:id', module: 'Elencos', summary: 'Detalha elenco e seus vinculos de atletas' },
    { method: 'PATCH', path: '/api/v1/rosters/:id', module: 'Elencos', summary: 'Atualiza nome, status, limites e notas do elenco' },
    { method: 'POST', path: '/api/v1/rosters/:id/entries', module: 'Elencos', summary: 'Vincula atleta validando posicao, limite e duplicidade ativa' },
    { method: 'PATCH', path: '/api/v1/rosters/:id/entries/:entryId', module: 'Elencos', summary: 'Atualiza, desativa ou reativa vinculo com checagem de conflito e limite' },
    // Presidentes (2)
    { method: 'GET', path: '/api/v1/presidents', module: 'Presidentes', summary: 'Consulta presidentes atuais ou historico completo (current=false)' },
    { method: 'POST', path: '/api/v1/presidents/assign', module: 'Presidentes', summary: 'Nomeia ou sucede presidente preservando mandato anterior' },
    // Draft (6)
    { method: 'GET', path: '/api/v1/draft/events', module: 'Draft', summary: 'Lista eventos de Draft com contagens de picks' },
    { method: 'GET', path: '/api/v1/draft/:year', module: 'Draft', summary: 'Consulta evento de Draft e ordem das picks por ano' },
    { method: 'PATCH', path: '/api/v1/draft/:year', module: 'Draft', summary: 'Atualiza metadados e status do evento de Draft' },
    { method: 'POST', path: '/api/v1/draft/:year/picks', module: 'Draft', summary: 'Adiciona escolha ao evento de Draft' },
    { method: 'POST', path: '/api/v1/draft/:year/swap', module: 'Draft', summary: 'Permuta current_team_id entre duas escolhas do Draft' },
    { method: 'PATCH', path: '/api/v1/draft/picks/:pickId', module: 'Draft', summary: 'Registra trade ou selecao de atleta preservando original_team_id' },
    // Temporadas (3)
    { method: 'GET', path: '/api/v1/seasons', module: 'Temporadas', summary: 'Lista temporadas com contagens de competicoes e elencos' },
    { method: 'POST', path: '/api/v1/seasons', module: 'Temporadas', summary: 'Cria temporada oficial' },
    { method: 'PATCH', path: '/api/v1/seasons/:id', module: 'Temporadas', summary: 'Atualiza temporada (schema estrito; code e year imutaveis)' },
    // Competições (7)
    { method: 'GET', path: '/api/v1/competitions', module: 'Competições', summary: 'Lista competicoes oficiais' },
    { method: 'POST', path: '/api/v1/competitions', module: 'Competições', summary: 'Cadastra nova competicao oficial' },
    { method: 'GET', path: '/api/v1/competitions/:id', module: 'Competições', summary: 'Detalha competicao com fases, grupos, equipes e partidas' },
    { method: 'PATCH', path: '/api/v1/competitions/:id', module: 'Competições', summary: 'Atualiza competicao (schema estrito; code, modality_id e season_id imutaveis)' },
    { method: 'POST', path: '/api/v1/competitions/:id/stages', module: 'Competições', summary: 'Adiciona fase a competicao' },
    { method: 'POST', path: '/api/v1/competitions/stages/:stageId/groups', module: 'Competições', summary: 'Adiciona grupo a uma fase' },
    { method: 'POST', path: '/api/v1/competitions/groups/:groupId/teams', module: 'Competições', summary: 'Inscreve equipe em um grupo' },
    // Partidas (4)
    { method: 'GET', path: '/api/v1/matches', module: 'Partidas', summary: 'Lista partidas multi-formato e participantes' },
    { method: 'POST', path: '/api/v1/matches', module: 'Partidas', summary: 'Agenda partida oficial (bloqueia origem game identificada)' },
    { method: 'POST', path: '/api/v1/matches/:id/result', module: 'Partidas', summary: 'Registra resultado oficial (HTTP 403 se origem game identificada)' },
    { method: 'PATCH', path: '/api/v1/matches/:id/status', module: 'Partidas', summary: 'Atualiza status oficial da partida (bloqueia origem game identificada)' },
    // Isolamento Game (2)
    { method: 'GET', path: '/api/v1/game-isolation/records', module: 'Isolamento Game', summary: 'Consulta politica, registros isolados e tentativas bloqueadas' },
    { method: 'POST', path: '/api/v1/game-isolation/records', module: 'Isolamento Game', summary: 'Recebe simulacao do jogo em tabela separada sem alterar base oficial' },
    // Ratings & Estatísticas (8)
    { method: 'GET', path: '/api/v1/ratings-stats/ratings/definitions', module: 'Ratings & Estatísticas', summary: 'Lista definicoes de ratings com contagem de snapshots' },
    { method: 'POST', path: '/api/v1/ratings-stats/ratings/definitions', module: 'Ratings & Estatísticas', summary: 'Cria definicao de rating validando modality_id e rule_version_id' },
    { method: 'GET', path: '/api/v1/ratings-stats/ratings/snapshots', module: 'Ratings & Estatísticas', summary: 'Lista ultimos 200 snapshots oficiais de rating' },
    { method: 'POST', path: '/api/v1/ratings-stats/ratings/snapshots', module: 'Ratings & Estatísticas', summary: 'Registra snapshot oficial de rating (bloqueia origem game identificada)' },
    { method: 'GET', path: '/api/v1/ratings-stats/stats/definitions', module: 'Ratings & Estatísticas', summary: 'Lista definicoes de metricas estatisticas por modalidade' },
    { method: 'POST', path: '/api/v1/ratings-stats/stats/definitions', module: 'Ratings & Estatísticas', summary: 'Cria definicao de metrica estatistica' },
    { method: 'GET', path: '/api/v1/ratings-stats/stats/records', module: 'Ratings & Estatísticas', summary: 'Lista ultimos 200 registros oficiais de estatisticas' },
    { method: 'POST', path: '/api/v1/ratings-stats/stats/records', module: 'Ratings & Estatísticas', summary: 'Registra estatistica oficial (bloqueia origem game identificada)' },
    // Regras & Auditoria (4)
    { method: 'GET', path: '/api/v1/rules', module: 'Regras & Auditoria', summary: 'Lista versoes de regras e status de travamento' },
    { method: 'POST', path: '/api/v1/rules', module: 'Regras & Auditoria', summary: 'Cria nova versao encadeada por supersedes_version_id' },
    { method: 'PATCH', path: '/api/v1/rules/:id', module: 'Regras & Auditoria', summary: 'Atualiza ou trava versao de regra (trigger bloqueia versoes travadas)' },
    { method: 'GET', path: '/api/v1/rules/audit-log', module: 'Regras & Auditoria', summary: 'Consulta trilha de auditoria imutavel (limite 1..300)' },
  ],
};

export function createDocsRouter(): Router {
  const router = Router();
  router.get('/', (_req, res) => {
    res.json(DATA_MODEL_DOCS);
  });
  return router;
}
