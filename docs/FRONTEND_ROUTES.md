# Documentação de Rotas — Knight League Frontend

O frontend implementa as **18 rotas** identificadas no site publicado `https://knight-league-thirteen-paths.lovable.app/`, utilizando roteamento cliente via History API (`src/league/router.tsx`) — compatível com o fallback SPA já existente em `server.ts`.

## Matriz Completa de Rotas (18)

| # | Caminho | Navegação | Título (`<title>`) | Componente | Serviço Core preparado (desativado) |
| --- | --- | --- | --- | --- | --- |
| 1 | `/` | Sidebar #1 | `Dashboard \| Knight League` | `DashboardPage` | — (estrutura institucional oficial) |
| 2 | `/competicoes` | Sidebar #2 | `Competições \| Knight League` | `CompetitionsPage` | `coreServices.competitions.list` |
| 3 | `/competicoes/qualifier` | Card / Link | `QUALIFIER \| Knight League` | `CompetitionDetailPage('qualifier')` | Pendente (`C12` — sem filtro oficial no Core) |
| 4 | `/competicoes/major` | Card / Link | `MAJOR \| Knight League` | `CompetitionDetailPage('major')` | Pendente (`C12` — sem filtro oficial no Core) |
| 5 | `/competicoes/the-crown` | Card / Link | `THE CROWN \| Knight League` | `CompetitionDetailPage('the-crown')` | Pendente (`C12` — sem filtro oficial no Core) |
| 6 | `/modalidades` | Sidebar #3 | `Modalidades \| Knight League` | `ModalitiesPage` | `coreServices.modalities.list` |
| 7 | `/equipes` | Sidebar #4 | `Equipes \| Knight League` | `TeamsPage` | `coreServices.teams.list` |
| 8 | `/equipes/:id` | Link direto | `Equipe \| Knight League` | `TeamDetailPage` | `coreServices.teams.get(id)` |
| 9 | `/atletas` | Sidebar #5 | `Atletas \| Knight League` | `AthletesPage` | `coreServices.athletes.list` |
| 10 | `/atletas/:id` | Link direto | `Atleta \| Knight League` | `AthleteDetailPage` | `coreServices.athletes.get(id)` |
| 11 | `/elencos` | Sidebar #6 | `Elencos \| Knight League` | `RostersPage` | `coreServices.rosters.list` |
| 12 | `/draft` | Sidebar #7 + Topbar | `Draft 2027 \| Knight League` | `DraftPage` | `coreServices.draft.getByYear(2027)` |
| 13 | `/calendarios` | Sidebar #8 | `Calendários \| Knight League` | `CalendarsPage` | `coreServices.matches.list` (datas pendentes) |
| 14 | `/resultados` | Sidebar #9 | `Resultados \| Knight League` | `ResultsPage` | `coreServices.matches.list` (separado por identidade `C12`) |
| 15 | `/rankings` | Sidebar #10 | `Rankings \| Knight League` | `RankingsPage` | Pendente (`C13` — sem critérios oficiais) |
| 16 | `/ratings` | Sidebar #11 | `Ratings \| Knight League` | `RatingsPage` | `coreServices.ratingsStats.listRatingDefinitions` |
| 17 | `/estatisticas` | Sidebar #12 | `Estatísticas \| Knight League` | `StatsPage` | `coreServices.ratingsStats.listStatDefinitions` |
| 18 | `/historico` | Sidebar #13 | `Histórico \| Knight League` | `HistoryPage` | `coreServices.seasons.list` |
| — | `*` | Fallback | `Página não encontrada \| Knight League` | `NotFoundPage` | — |

## Regras de Navegação
- Links internos usam `<LeagueLink>` (intercepta cliques simples sem modificadores e atualiza `window.history.pushState`, rolando ao topo).
- Suporte completo a botões Voltar/Avançar do navegador (`popstate`).
- `<title>` e `<meta name="description">` são atualizados dinamicamente a cada mudança de rota.
- Na sidebar, apenas `/` usa correspondência exata (`exact: true`); subrotas como `/competicoes/major` mantêm `Competições` destacada (`nav-active`, `aria-current="page"`).
