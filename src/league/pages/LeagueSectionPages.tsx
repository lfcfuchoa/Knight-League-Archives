import { coreServices } from '../../core/services';
import { useCoreQuery } from '../../core/useCoreQuery';
import { COMPETITION_IDENTITIES } from '../competitions';
import { CompetitionPanels } from '../components/CompetitionVisuals';
import { DataStatePanel, LeaguePage } from '../components/LeaguePage';
import { LeagueLink } from '../router';

export function ModalitiesPage() {
  const { state, retry } = useCoreQuery('modalities:list', () => coreServices.modalities.list());
  return (
    <LeaguePage
      title="Modalidades"
      description="Organização dos 12 esportes previstos na documentação oficial."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function TeamsPage() {
  const { state, retry } = useCoreQuery('teams:list', () => coreServices.teams.list());
  return (
    <LeaguePage
      title="Equipes"
      description="Diretório das 48 equipes previstas na documentação oficial."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function TeamDetailPage({ id }: { id: string }) {
  const { state, retry } = useCoreQuery(`teams:${id}`, () => coreServices.teams.get(id));
  return (
    <LeaguePage
      title="Equipe não disponível"
      description="O perfil individual depende do cadastro oficial. Não há dados verificados para este identificador."
    >
      <LeagueLink to="/equipes" className="back-link detail-back">
        ← Todas as equipes
      </LeagueLink>
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function AthletesPage() {
  const { state, retry } = useCoreQuery('athletes:list', () => coreServices.athletes.list());
  return (
    <LeaguePage
      title="Atletas"
      description="Perfis e participação dos atletas por modalidade."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function AthleteDetailPage({ id }: { id: string }) {
  const { state, retry } = useCoreQuery(`athletes:${id}`, () => coreServices.athletes.get(id));
  return (
    <LeaguePage
      title="Atleta não disponível"
      description="O perfil individual depende do cadastro oficial. Não há dados verificados para este identificador."
    >
      <LeagueLink to="/atletas" className="back-link detail-back">
        ← Todos os atletas
      </LeagueLink>
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function RostersPage() {
  const { state, retry } = useCoreQuery('rosters:list', () => coreServices.rosters.list());
  return (
    <LeaguePage
      title="Elencos"
      description="Cada equipe tem seu elenco organizado separadamente por modalidade."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function DraftPage() {
  const { state, retry } = useCoreQuery('draft:2027', () => coreServices.draft.getByYear(2027));
  return (
    <LeaguePage
      title="Draft 2027"
      description="A próxima edição do Draft da Knight League. Datas, elegibilidade e ordem de escolhas aguardam definição oficial."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function CalendarsPage() {
  const { state, retry } = useCoreQuery('matches:calendars', () => coreServices.matches.list());
  return (
    <LeaguePage
      title="Calendários"
      description="Agenda de jogos e eventos oficiais por modalidade."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function ResultsPage() {
  return (
    <LeaguePage
      title="Resultados"
      description="Resultados oficiais, organizados por competição e modalidade."
    >
      {COMPETITION_IDENTITIES.map((identity) => (
        <section
          key={identity.id}
          data-competition={identity.id}
          className="results-group"
        >
          <h2>{identity.name}</h2>
          <CompetitionPanels identity={identity} section="scores" />
        </section>
      ))}
    </LeaguePage>
  );
}

export function RankingsPage() {
  return (
    <LeaguePage
      title="Rankings"
      description="Classificações oficiais de equipes e atletas por modalidade."
    >
      {COMPETITION_IDENTITIES.map((identity) => (
        <section
          key={identity.id}
          data-competition={identity.id}
          className="results-group"
        >
          <h2>{identity.name}</h2>
          <CompetitionPanels identity={identity} section="table" />
        </section>
      ))}
    </LeaguePage>
  );
}

export function RatingsPage() {
  const { state, retry } = useCoreQuery('ratings:definitions', () =>
    coreServices.ratingsStats.listRatingDefinitions(),
  );
  return (
    <LeaguePage
      title="Ratings"
      description="Avaliações oficiais. Os critérios serão apresentados quando forem definidos."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function StatsPage() {
  const { state, retry } = useCoreQuery('stats:definitions', () =>
    coreServices.ratingsStats.listStatDefinitions(),
  );
  return (
    <LeaguePage
      title="Estatísticas"
      description="Indicadores oficiais de desempenho por equipe, atleta e modalidade."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function HistoryPage() {
  const { state, retry } = useCoreQuery('seasons:history', () => coreServices.seasons.list());
  return (
    <LeaguePage
      title="Histórico"
      description="Arquivo de temporadas, competições e conquistas oficiais."
    >
      <DataStatePanel state={state} onRetry={retry} />
    </LeaguePage>
  );
}

export function NotFoundPage() {
  return (
    <div className="boundary-screen in-shell">
      <div className="boundary-card">
        <p className="eyebrow page-eyebrow">ERRO 404</p>
        <h1>Página não encontrada</h1>
        <p>A página solicitada não existe ou foi movida.</p>
        <div className="boundary-actions">
          <LeagueLink to="/" className="primary-action">
            Voltar ao Dashboard
          </LeagueLink>
        </div>
      </div>
    </div>
  );
}
