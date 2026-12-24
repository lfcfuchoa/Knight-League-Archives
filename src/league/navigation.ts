import {
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Crosshair,
  Gauge,
  History,
  Layers,
  LayoutDashboard,
  Medal,
  Trophy,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface LeagueNavItem {
  readonly to: string;
  readonly label: string;
  readonly icon: LucideIcon;
  readonly badge?: string;
}

/**
 * 13 caminhos principais da navegacao oficial do Knight League
 * (knight-league-thirteen-paths.lovable.app).
 */
export const LEAGUE_NAV_ITEMS: readonly LeagueNavItem[] = Object.freeze([
  { to: '/', label: 'Dashboard', icon: LayoutDashboard },
  { to: '/competicoes', label: 'Competições', icon: Trophy },
  { to: '/modalidades', label: 'Modalidades', icon: Layers },
  { to: '/equipes', label: 'Equipes', icon: Users },
  { to: '/atletas', label: 'Atletas', icon: UserRound },
  { to: '/elencos', label: 'Elencos', icon: ClipboardList },
  { to: '/draft', label: 'Draft', icon: Crosshair, badge: '2027' },
  { to: '/calendarios', label: 'Calendários', icon: CalendarDays },
  { to: '/resultados', label: 'Resultados', icon: Medal },
  { to: '/rankings', label: 'Rankings', icon: ChartColumn },
  { to: '/ratings', label: 'Ratings', icon: Gauge },
  { to: '/estatisticas', label: 'Estatísticas', icon: ChartColumn },
  { to: '/historico', label: 'Histórico', icon: History },
]);
