export type CompetitionId = 'qualifier' | 'major' | 'the-crown';

export interface CompetitionIdentity {
  readonly id: CompetitionId;
  readonly name: string;
  readonly label: string;
  readonly description: string;
  readonly background: string;
  readonly logo: string;
  readonly trophy: string;
  readonly path: `/competicoes/${CompetitionId}`;
}

export const KNIGHT_LEAGUE_LOGO_URL = '/assets/knight-league/knight-league-logo.png';

/**
 * Identidades competitivas oficiais recuperadas diretamente da referencia
 * publicada em https://knight-league-thirteen-paths.lovable.app/.
 * A associacao com a tabela `competitions` do Core permanece pendente (C12).
 */
export const COMPETITION_IDENTITIES: readonly CompetitionIdentity[] = Object.freeze([
  {
    id: 'qualifier',
    name: 'QUALIFIER',
    label: 'Precisão. Disputa. Conquista.',
    description: 'Minimalismo e intensidade competitiva.',
    background: '/assets/knight-league/qualifier_fundo.png',
    logo: '/assets/knight-league/qualifier_horizontal.png',
    trophy: '/assets/knight-league/qualifier_trophy.png',
    path: '/competicoes/qualifier',
  },
  {
    id: 'major',
    name: 'MAJOR',
    label: 'Grandiosidade em cada disputa.',
    description: 'Uma identidade de prestígio, em vermelho, roxo e ouro.',
    background: '/assets/knight-league/major_fundo.png',
    logo: '/assets/knight-league/major_horizontal.png',
    trophy: '/assets/knight-league/major_trophy.png',
    path: '/competicoes/major',
  },
  {
    id: 'the-crown',
    name: 'THE CROWN',
    label: 'O mais alto nível da liga.',
    description: 'Elegância e exclusividade no topo da Knight League.',
    background: '/assets/knight-league/the_crown_fundo.png',
    logo: '/assets/knight-league/the_crown_horizontal.png',
    trophy: '/assets/knight-league/the_crown_trophy.png',
    path: '/competicoes/the-crown',
  },
]);

export function getCompetitionIdentity(id: CompetitionId): CompetitionIdentity {
  const found = COMPETITION_IDENTITIES.find((c) => c.id === id);
  if (!found) {
    throw new Error(`Identidade competitiva desconhecida: ${id}`);
  }
  return found;
}
