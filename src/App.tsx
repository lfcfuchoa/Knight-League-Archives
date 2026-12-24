import { LeagueErrorBoundary } from './league/components/ErrorBoundary';
import { LeagueShell } from './league/components/LeagueShell';
import {
  CompetitionIdentityPage,
  CompetitionsPage,
} from './league/pages/CompetitionsPage';
import { DashboardPage } from './league/pages/DashboardPage';
import {
  AthleteDetailPage,
  AthletesPage,
  CalendarsPage,
  DraftPage,
  HistoryPage,
  ModalitiesPage,
  NotFoundPage,
  RankingsPage,
  RatingsPage,
  ResultsPage,
  RostersPage,
  StatsPage,
  TeamDetailPage,
  TeamsPage,
} from './league/pages/LeagueSectionPages';
import { LeagueRouterProvider, useLeagueRouter } from './league/router';

function LeagueRouteOutlet() {
  const { match } = useLeagueRouter();

  switch (match.routeId) {
    case 'dashboard':
      return <DashboardPage />;
    case 'competitions':
      return <CompetitionsPage />;
    case 'competition-qualifier':
      return <CompetitionIdentityPage id="qualifier" />;
    case 'competition-major':
      return <CompetitionIdentityPage id="major" />;
    case 'competition-the-crown':
      return <CompetitionIdentityPage id="the-crown" />;
    case 'modalities':
      return <ModalitiesPage />;
    case 'teams':
      return <TeamsPage />;
    case 'team-detail':
      return <TeamDetailPage id={match.params.id} />;
    case 'athletes':
      return <AthletesPage />;
    case 'athlete-detail':
      return <AthleteDetailPage id={match.params.id} />;
    case 'rosters':
      return <RostersPage />;
    case 'draft':
      return <DraftPage />;
    case 'calendars':
      return <CalendarsPage />;
    case 'results':
      return <ResultsPage />;
    case 'rankings':
      return <RankingsPage />;
    case 'ratings':
      return <RatingsPage />;
    case 'stats':
      return <StatsPage />;
    case 'history':
      return <HistoryPage />;
    case 'not-found':
      return <NotFoundPage />;
  }
}

export default function App() {
  return (
    <LeagueRouterProvider>
      <LeagueErrorBoundary>
        <LeagueShell>
          <LeagueRouteOutlet />
        </LeagueShell>
      </LeagueErrorBoundary>
    </LeagueRouterProvider>
  );
}
