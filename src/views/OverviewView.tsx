import { ArrowRight } from 'lucide-react';
import type { HealthData } from '../lib/types';

export type NavSection =
  | 'overview'
  | 'modalities'
  | 'teams'
  | 'athletes'
  | 'rosters'
  | 'draft'
  | 'competitions'
  | 'ratings'
  | 'governance'
  | 'docs';

interface OverviewViewProps {
  health: HealthData | null;
  loading: boolean;
  onNavigate: (section: NavSection) => void;
}

export function OverviewView({ health, loading, onNavigate }: OverviewViewProps) {
  if (loading && !health) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-24 bg-white border border-slate-200 rounded-lg animate-pulse" />
          ))}
        </div>
        <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
      </div>
    );
  }

  const c = health?.counts;

  const primaryStats: Array<{ label: string; value: number; detail: string; target: NavSection }> = [
    {
      label: 'Modalidades oficiais',
      value: c?.modalities ?? 0,
      detail: `${c?.pendingModalities ?? 0} pendentes de regulamento`,
      target: 'modalities',
    },
    {
      label: 'Equipes cadastradas',
      value: c?.teams ?? 0,
      detail: `${c?.assignedPresidents ?? 0} com presidente atual`,
      target: 'teams',
    },
    {
      label: 'Draft 2027 (escolhas)',
      value: c?.draftPicks ?? 0,
      detail: 'Ordem da Rodada 1 editavel',
      target: 'draft',
    },
    {
      label: 'Competições e partidas',
      value: c?.competitions ?? 0,
      detail: `${c?.matches ?? 0} partidas registradas`,
      target: 'competitions',
    },
  ];

  const secondaryRows: Array<{ label: string; value: number; note: string; target: NavSection }> = [
    {
      label: 'Pessoas registradas',
      value: c?.people ?? 0,
      note: 'Identidade base separada de papeis',
      target: 'athletes',
    },
    {
      label: 'Atletas cadastrados',
      value: c?.athletes ?? 0,
      note: 'Sem estatisticas inventadas no seed',
      target: 'athletes',
    },
    {
      label: 'Elencos e vinculos',
      value: c?.rosters ?? 0,
      note: `${c?.rosterEntries ?? 0} entradas de atletas`,
      target: 'rosters',
    },
    {
      label: 'Definicoes de rating / metricas',
      value: (c?.ratingDefinitions ?? 0) + (c?.statMetricDefinitions ?? 0),
      note: `${c?.ratingSnapshots ?? 0} ratings · ${c?.statRecords ?? 0} registros`,
      target: 'ratings',
    },
    {
      label: 'Versoes de regras',
      value: c?.ruleVersions ?? 0,
      note: 'Trilha de regulamentos versionados',
      target: 'governance',
    },
    {
      label: 'Registros de auditoria',
      value: c?.auditLogs ?? 0,
      note: `${health?.guards.blockedGameWriteAttempts ?? 0} bloqueios do Game`,
      target: 'governance',
    },
  ];

  return (
    <div className="space-y-8">
      <div className="bg-white border border-slate-200 rounded-lg p-6">
        <h1 className="text-xl font-semibold text-slate-900 tracking-tight">
          Infraestrutura central de dados oficiais
        </h1>
        <p className="text-sm text-slate-600 mt-2 max-w-3xl leading-relaxed">
          O Knight League Core concentra os cadastros estruturais das 12 modalidades, 48 equipes oficiais, pessoas, atletas, elencos, presidentes, ordem do Draft de 2027, competições multi-formato e governança de regras com auditoria imutável.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          <span>Schema v{health?.schemaVersion ?? '1.0.0'}</span>
          <span aria-hidden="true">·</span>
          <span>{health?.databaseEngine ?? 'SQLite'}</span>
          <span aria-hidden="true">·</span>
          <span>API modular em /api/v1</span>
        </div>
      </div>

      <section aria-label="Resumo principal do banco">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {primaryStats.map((stat) => (
            <button
              key={stat.label}
              type="button"
              onClick={() => onNavigate(stat.target)}
              className="text-left bg-white border border-slate-200 hover:border-slate-300 rounded-lg p-5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-600">{stat.label}</span>
                <ArrowRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-[#0F2942] transition-colors" />
              </div>
              <div className="text-3xl font-semibold text-slate-900 tabular-nums mt-2">{stat.value}</div>
              <div className="text-xs text-slate-500 mt-1">{stat.detail}</div>
            </button>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <section className="lg:col-span-2 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">Entidades e integridade do banco</h2>
            <button
              type="button"
              onClick={() => onNavigate('docs')}
              className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
            >
              Ver modelo e API
            </button>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-5">Entidade</th>
                <th className="py-2.5 px-5">Observação</th>
                <th className="py-2.5 px-5 text-right">Registros</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {secondaryRows.map((row) => (
                <tr
                  key={row.label}
                  onClick={() => onNavigate(row.target)}
                  className="hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  <td className="py-3 px-5 font-medium text-slate-900">{row.label}</td>
                  <td className="py-3 px-5 text-slate-500 text-xs">{row.note}</td>
                  <td className="py-3 px-5 text-right font-mono tabular-nums text-slate-800">{row.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="bg-white border border-slate-200 rounded-lg p-5">
          <h2 className="text-sm font-semibold text-slate-900">Limites e proteções ativas</h2>
          <p className="text-xs text-slate-500 mt-1">
            Garantias aplicadas na camada de API e no banco SQLite.
          </p>
          <dl className="mt-4 divide-y divide-slate-100 text-sm">
            <div className="py-3">
              <dt className="font-medium text-slate-900 text-xs">Engines de simulação</dt>
              <dd className="text-xs text-slate-600 mt-0.5">
                Não implementadas nesta fase (12 modalidades em estado inicial).
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-medium text-slate-900 text-xs">Isolamento do Knight League Game</dt>
              <dd className="text-xs text-slate-600 mt-0.5">
                Bloqueio HTTP 403 nos endpoints oficiais. Dados simulados ficam em tabela separada ({c?.gameSandboxRecords ?? 0} registros isolados).
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-medium text-slate-900 text-xs">Formatos de partida heterogêneos</dt>
              <dd className="text-xs text-slate-600 mt-0.5">
                Cada modalidade mantém seu próprio tipo de disputa e payload JSON flexível.
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-medium text-slate-900 text-xs">Regulamentos pendentes</dt>
              <dd className="text-xs text-slate-600 mt-0.5">
                Nenhuma regra pendente é travada automaticamente. Versões ativas viram imutáveis via trigger.
              </dd>
            </div>
          </dl>
        </section>
      </div>
    </div>
  );
}
