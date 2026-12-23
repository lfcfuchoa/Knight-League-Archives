export const MATCH_FORMAT_LABELS: Record<string, string> = {
  CUSTOM_PENDING: 'Pendente de definicao',
  TIME_BASED_GOALS: 'Tempo e gols',
  SETS_BASED: 'Sets e pontos',
  POINTS_RANKING: 'Ranking por pontos',
  ROUNDS_BASED: 'Rounds eliminatorios',
  MULTI_HEAT: 'Baterias multiplas',
  HEAD_TO_HEAD_BOARD: 'Confronto direto / tabuleiro',
  OBJECTIVE_BASED: 'Objetivos taticos',
};

export const REGULATION_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente',
  DRAFT: 'Rascunho',
  UNDER_REVIEW: 'Em revisao',
  APPROVED: 'Aprovado',
  LOCKED: 'Travado',
};

export const TEAM_STATUS_LABELS: Record<string, string> = {
  ACTIVE: 'Ativa',
  PENDING_SETUP: 'Configuracao pendente',
  SUSPENDED: 'Suspensa',
  INACTIVE: 'Inativa',
};

export const ATHLETE_STATUS_LABELS: Record<string, string> = {
  FREE_AGENT: 'Agente livre',
  CONTRACTED: 'Com elenco',
  DRAFT_PROSPECT: 'Prospecto de Draft',
  INACTIVE: 'Inativo',
  RETIRED: 'Aposentado',
};

export const SQUAD_ROLE_LABELS: Record<string, string> = {
  STARTER: 'Titular',
  RESERVE: 'Reserva',
  CAPTAIN: 'Capitao',
  WILDCARD: 'Wildcard',
  DEVELOPMENT: 'Desenvolvimento',
  UNASSIGNED: 'Sem funcao',
};

export const DRAFT_STATUS_LABELS: Record<string, string> = {
  PLANNED: 'Planejado',
  ORDER_PENDING: 'Ordem pendente',
  ORDER_CONFIRMED: 'Ordem confirmada',
  IN_PROGRESS: 'Em andamento',
  COMPLETED: 'Concluido',
  OPEN: 'Em aberto',
  ASSIGNED: 'Selecionada',
  TRADED: 'Trocada',
  LOCKED: 'Travada',
};

export const COMPETITION_FORMAT_LABELS: Record<string, string> = {
  PENDING_REGULATION: 'Regulamento pendente',
  LEAGUE: 'Pontos corridos / Liga',
  GROUPS_AND_KNOCKOUT: 'Grupos e mata-mata',
  KNOCKOUT: 'Mata-mata',
  SWISS: 'Sistema suico',
  CIRCUIT: 'Circuito / etapas',
  CUSTOM_MULTI_STAGE: 'Multi-fases personalizado',
};

export const STAGE_TYPE_LABELS: Record<string, string> = {
  GROUP_STAGE: 'Fase de grupos',
  LEAGUE_PHASE: 'Fase de liga',
  KNOCKOUT: 'Mata-mata',
  SWISS: 'Suico',
  PLAY_IN: 'Play-in',
  FINAL: 'Final',
  HEAT_SERIES: 'Serie de baterias',
  CUSTOM_PENDING: 'Pendente',
};

export const MATCH_STATUS_LABELS: Record<string, string> = {
  SCHEDULED: 'Agendada',
  LIVE: 'Ao vivo',
  COMPLETED: 'Finalizada',
  POSTPONED: 'Adiada',
  CANCELLED: 'Cancelada',
  AWARDED: 'Homologada W.O.',
};

export const RULE_STATUS_LABELS: Record<string, string> = {
  PENDING: 'Pendente',
  DRAFT: 'Rascunho',
  UNDER_REVIEW: 'Em revisao',
  ACTIVE: 'Ativa (travada)',
  SUPERSEDED: 'Substituida',
  ARCHIVED: 'Arquivada',
};

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  CREATE: 'Criacao',
  UPDATE: 'Atualizacao',
  DELETE: 'Remocao',
  LOCK: 'Travamento',
  ASSIGN: 'Nomeacao',
  SUCCESSION: 'Sucessao',
  ROSTER_MOVE: 'Movimentacao de elenco',
  DRAFT_UPDATE: 'Atualizacao de Draft',
  OFFICIAL_RESULT_RECORDED: 'Resultado oficial',
  ISOLATED_INGEST: 'Ingestao isolada (Game)',
  BLOCKED_GAME_WRITE: 'Escrita Game bloqueada',
  RULE_VERSION_CHANGE: 'Nova versao de regra',
};

export function labelFor(map: Record<string, string>, key: string | null | undefined): string {
  if (!key) return '—';
  return map[key] ?? key;
}

export function statusTextColor(status: string): string {
  switch (status) {
    case 'ACTIVE':
    case 'APPROVED':
    case 'COMPLETED':
    case 'ORDER_CONFIRMED':
    case 'ASSIGNED':
    case 'OFFICIAL_RESULT_RECORDED':
      return 'text-[#15803D]';
    case 'BLOCKED_GAME_WRITE':
    case 'CANCELLED':
    case 'SUSPENDED':
      return 'text-[#B91C1C]';
    case 'PENDING':
    case 'PENDING_SETUP':
    case 'PENDING_REGULATION':
    case 'ORDER_PENDING':
    case 'PENDING_DEFINITION':
    case 'UNDER_REVIEW':
    case 'TRADED':
      return 'text-[#B45309]';
    default:
      return 'text-[#475569]';
  }
}
