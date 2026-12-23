import {
  BookOpen,
  ClipboardList,
  Database,
  Layers,
  Menu,
  RefreshCw,
  Scale,
  Shield,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { apiRequest } from './lib/api';
import type { HealthData } from './lib/types';
import { AthletesView } from './views/AthletesView';
import { CompetitionsView } from './views/CompetitionsView';
import { DraftView } from './views/DraftView';
import { GovernanceView } from './views/GovernanceView';
import { ModalitiesView } from './views/ModalitiesView';
import { ModelApiView } from './views/ModelApiView';
import { OverviewView, type NavSection } from './views/OverviewView';
import { RatingsStatsView } from './views/RatingsStatsView';
import { RostersView } from './views/RostersView';
import { TeamsView } from './views/TeamsView';

interface NavItem {
  id: NavSection;
  label: string;
  icon: typeof Database;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'overview', label: 'Visão geral', icon: Database },
  { id: 'modalities', label: 'Modalidades', icon: Layers },
  { id: 'teams', label: 'Equipes e presidentes', icon: Shield },
  { id: 'athletes', label: 'Pessoas e atletas', icon: Users },
  { id: 'rosters', label: 'Elencos e posições', icon: ClipboardList },
  { id: 'draft', label: 'Draft 2027', icon: Scale },
  { id: 'competitions', label: 'Competições e partidas', icon: Trophy },
  { id: 'ratings', label: 'Ratings e estatísticas', icon: Scale },
  { id: 'governance', label: 'Regras e auditoria', icon: Shield },
  { id: 'docs', label: 'Modelo e API', icon: BookOpen },
];

export default function App() {
  const [active, setActive] = useState<NavSection>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [health, setHealth] = useState<HealthData | null>(null);
  const [loadingHealth, setLoadingHealth] = useState(true);

  const loadHealth = useCallback(async () => {
    setLoadingHealth(true);
    try {
      const res = await apiRequest<HealthData>('/health');
      setHealth(res);
    } catch {
      // Keep previous health state if transient failure occurs
    } finally {
      setLoadingHealth(false);
    }
  }, []);

  useEffect(() => {
    loadHealth();
  }, [loadHealth]);

  const activeItem = NAV_ITEMS.find((i) => i.id === active) ?? NAV_ITEMS[0];

  const handleSelectNav = (id: NavSection) => {
    setActive(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen flex bg-[#F6F8FA] text-[#0F172A]">
      {/* Mobile drawer overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-40 bg-slate-900/40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white border-r border-slate-200 flex flex-col transition-transform duration-150 lg:static lg:translate-x-0 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => handleSelectNav('overview')}
            className="text-sm font-bold tracking-tight text-[#0F2942] whitespace-nowrap cursor-pointer"
          >
            Knight League Core
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Fechar menu"
            className="lg:hidden p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <nav aria-label="Módulos do sistema" className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = active === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer text-left whitespace-nowrap ${
                  isActive
                    ? 'bg-[#0F2942] text-white'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="px-5 py-3 border-t border-slate-200 text-xs text-slate-500">
          Schema v{health?.schemaVersion ?? '1.0.0'}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-14 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 shrink-0 sticky top-0 z-30">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Abrir menu"
              className="lg:hidden p-1.5 text-slate-600 hover:bg-slate-100 rounded-md cursor-pointer"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2 text-xs min-w-0">
              <span className="text-slate-500 hidden sm:inline whitespace-nowrap">Knight League Core</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-semibold text-slate-900 truncate whitespace-nowrap">
                {activeItem.label}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={loadHealth}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-md transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingHealth ? 'animate-spin' : ''}`} />
            Atualizar
          </button>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 max-w-[1360px] w-full mx-auto">
          {active === 'overview' && (
            <OverviewView health={health} loading={loadingHealth} onNavigate={setActive} />
          )}
          {active === 'modalities' && <ModalitiesView onMutated={loadHealth} />}
          {active === 'teams' && <TeamsView onMutated={loadHealth} />}
          {active === 'athletes' && <AthletesView onMutated={loadHealth} />}
          {active === 'rosters' && <RostersView onMutated={loadHealth} />}
          {active === 'draft' && <DraftView onMutated={loadHealth} />}
          {active === 'competitions' && <CompetitionsView onMutated={loadHealth} />}
          {active === 'ratings' && <RatingsStatsView onMutated={loadHealth} />}
          {active === 'governance' && <GovernanceView onMutated={loadHealth} />}
          {active === 'docs' && <ModelApiView />}
        </main>
      </div>
    </div>
  );
}
