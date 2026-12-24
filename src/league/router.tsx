import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export interface RouteMatch {
  readonly routeId:
    | 'dashboard'
    | 'competitions'
    | 'competition-qualifier'
    | 'competition-major'
    | 'competition-the-crown'
    | 'modalities'
    | 'teams'
    | 'team-detail'
    | 'athletes'
    | 'athlete-detail'
    | 'rosters'
    | 'draft'
    | 'calendars'
    | 'results'
    | 'rankings'
    | 'ratings'
    | 'stats'
    | 'history'
    | 'not-found';
  readonly params: Record<string, string>;
  readonly title: string;
  readonly description: string;
}

export const KNOWN_STATIC_ROUTES: readonly string[] = Object.freeze([
  '/',
  '/competicoes',
  '/competicoes/qualifier',
  '/competicoes/major',
  '/competicoes/the-crown',
  '/modalidades',
  '/equipes',
  '/atletas',
  '/elencos',
  '/draft',
  '/calendarios',
  '/resultados',
  '/rankings',
  '/ratings',
  '/estatisticas',
  '/historico',
]);

export function normalizePathname(raw: string): string {
  const clean = raw.split('?')[0].split('#')[0];
  if (!clean || clean === '/') return '/';
  return clean.endsWith('/') ? clean.slice(0, -1) : clean;
}

export function matchLeagueRoute(rawPathname: string): RouteMatch {
  const p = normalizePathname(rawPathname);

  switch (p) {
    case '/':
      return {
        routeId: 'dashboard',
        params: {},
        title: 'Dashboard | Knight League',
        description: 'Visão geral do ecossistema multiesportivo Knight League.',
      };
    case '/competicoes':
      return {
        routeId: 'competitions',
        params: {},
        title: 'Competições | Knight League',
        description: 'Três identidades. Uma liga. Conheça as competições da Knight League.',
      };
    case '/competicoes/qualifier':
      return {
        routeId: 'competition-qualifier',
        params: {},
        title: 'QUALIFIER | Knight League',
        description: 'Precisão. Disputa. Conquista.',
      };
    case '/competicoes/major':
      return {
        routeId: 'competition-major',
        params: {},
        title: 'MAJOR | Knight League',
        description: 'Grandiosidade em cada disputa.',
      };
    case '/competicoes/the-crown':
      return {
        routeId: 'competition-the-crown',
        params: {},
        title: 'THE CROWN | Knight League',
        description: 'O mais alto nível da liga.',
      };
    case '/modalidades':
      return {
        routeId: 'modalities',
        params: {},
        title: 'Modalidades | Knight League',
        description: 'Organização dos 12 esportes previstos na documentação oficial.',
      };
    case '/equipes':
      return {
        routeId: 'teams',
        params: {},
        title: 'Equipes | Knight League',
        description: 'Diretório das 48 equipes previstas na documentação oficial.',
      };
    case '/atletas':
      return {
        routeId: 'athletes',
        params: {},
        title: 'Atletas | Knight League',
        description: 'Perfis e participação dos atletas por modalidade.',
      };
    case '/elencos':
      return {
        routeId: 'rosters',
        params: {},
        title: 'Elencos | Knight League',
        description: 'Cada equipe tem seu elenco organizado separadamente por modalidade.',
      };
    case '/draft':
      return {
        routeId: 'draft',
        params: {},
        title: 'Draft 2027 | Knight League',
        description: 'A próxima edição do Draft da Knight League. Datas, elegibilidade e ordem de escolhas aguardam definição oficial.',
      };
    case '/calendarios':
      return {
        routeId: 'calendars',
        params: {},
        title: 'Calendários | Knight League',
        description: 'Agenda de jogos e eventos oficiais por modalidade.',
      };
    case '/resultados':
      return {
        routeId: 'results',
        params: {},
        title: 'Resultados | Knight League',
        description: 'Resultados oficiais, organizados por competição e modalidade.',
      };
    case '/rankings':
      return {
        routeId: 'rankings',
        params: {},
        title: 'Rankings | Knight League',
        description: 'Classificações oficiais de equipes e atletas por modalidade.',
      };
    case '/ratings':
      return {
        routeId: 'ratings',
        params: {},
        title: 'Ratings | Knight League',
        description: 'Avaliações oficiais. Os critérios serão apresentados quando forem definidos.',
      };
    case '/estatisticas':
      return {
        routeId: 'stats',
        params: {},
        title: 'Estatísticas | Knight League',
        description: 'Indicadores oficiais de desempenho por equipe, atleta e modalidade.',
      };
    case '/historico':
      return {
        routeId: 'history',
        params: {},
        title: 'Histórico | Knight League',
        description: 'Arquivo de temporadas, competições e conquistas oficiais.',
      };
  }

  const teamMatch = p.match(/^\/equipes\/([^/]+)$/);
  if (teamMatch) {
    return {
      routeId: 'team-detail',
      params: { id: decodeURIComponent(teamMatch[1]) },
      title: 'Equipe | Knight League',
      description: 'O perfil individual depende do cadastro oficial.',
    };
  }

  const athleteMatch = p.match(/^\/atletas\/([^/]+)$/);
  if (athleteMatch) {
    return {
      routeId: 'athlete-detail',
      params: { id: decodeURIComponent(athleteMatch[1]) },
      title: 'Atleta | Knight League',
      description: 'O perfil individual depende do cadastro oficial.',
    };
  }

  return {
    routeId: 'not-found',
    params: {},
    title: 'Página não encontrada | Knight League',
    description: 'A página solicitada não existe ou foi movida.',
  };
}

interface RouterContextValue {
  pathname: string;
  match: RouteMatch;
  navigate: (to: string) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

export function LeagueRouterProvider({ children }: { children: React.ReactNode }) {
  const [pathname, setPathname] = useState<string>(() =>
    typeof window !== 'undefined' ? normalizePathname(window.location.pathname) : '/',
  );

  const navigate = useCallback((to: string) => {
    const next = normalizePathname(to);
    if (typeof window !== 'undefined' && window.location.pathname !== next) {
      window.history.pushState({}, '', next);
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
    setPathname(next);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPathname(normalizePathname(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const match = matchLeagueRoute(pathname);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.title = match.title;
    const desc = document.querySelector('meta[name="description"]');
    if (desc) desc.setAttribute('content', match.description);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', match.title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', match.description);
  }, [match.title, match.description]);

  return (
    <RouterContext.Provider value={{ pathname, match, navigate }}>
      {children}
    </RouterContext.Provider>
  );
}

export function useLeagueRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) {
    throw new Error('useLeagueRouter deve ser usado dentro de LeagueRouterProvider');
  }
  return ctx;
}

export interface LeagueLinkProps extends React.AnchorHTMLAttributes<HTMLAnchorElement> {
  to: string;
  exact?: boolean;
  activeClassName?: string;
}

export function LeagueLink({
  to,
  exact = false,
  activeClassName,
  className = '',
  onClick,
  children,
  ...rest
}: LeagueLinkProps) {
  const { pathname, navigate } = useLeagueRouter();
  const target = normalizePathname(to);
  const isActive = exact ? pathname === target : pathname === target || (target !== '/' && pathname.startsWith(`${target}/`));

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    onClick?.(e);
    if (
      e.defaultPrevented ||
      e.button !== 0 ||
      e.metaKey ||
      e.ctrlKey ||
      e.shiftKey ||
      e.altKey ||
      rest.target === '_blank'
    ) {
      return;
    }
    e.preventDefault();
    navigate(target);
  };

  const combinedClass = [className, isActive && activeClassName ? activeClassName : '']
    .filter(Boolean)
    .join(' ');

  return (
    <a
      {...rest}
      href={target}
      className={combinedClass || undefined}
      aria-current={isActive ? 'page' : undefined}
      data-status={isActive ? 'active' : undefined}
      onClick={handleClick}
    >
      {children}
    </a>
  );
}
