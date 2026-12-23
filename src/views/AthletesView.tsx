import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import { ATHLETE_STATUS_LABELS, labelFor, statusTextColor } from '../lib/labels';
import type { Athlete, Person } from '../lib/types';

interface AthletesViewProps {
  onMutated: () => void;
}

export function AthletesView({ onMutated }: AthletesViewProps) {
  const [tab, setTab] = useState<'athletes' | 'people'>('athletes');
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [people, setPeople] = useState<Person[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creatingAthlete, setCreatingAthlete] = useState(false);
  const [fullName, setFullName] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [nationality, setNationality] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [status, setStatus] = useState('FREE_AGENT');
  const [draftEligible, setDraftEligible] = useState(true);
  const [draftYear, setDraftYear] = useState('2027');

  const [creatingPerson, setCreatingPerson] = useState(false);
  const [pFullName, setPFullName] = useState('');
  const [pNationality, setPNationality] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const [aRes, pRes] = await Promise.all([
        apiRequest<{ data: Athlete[] }>(`/athletes${qs}`),
        apiRequest<{ data: Person[] }>(`/people${qs}`),
      ]);
      setAthletes(aRes.data);
      setPeople(pRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar registros.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/athletes', {
        method: 'POST',
        body: JSON.stringify({
          person: {
            full_name: fullName,
            display_name: displayName || undefined,
            nationality: nationality || null,
            birth_date: birthDate || null,
          },
          status,
          draft_eligible: draftEligible,
          draft_year: draftEligible && draftYear ? Number(draftYear) : null,
        }),
      });
      setSuccess(`Atleta ${displayName || fullName} cadastrado com registro base em Pessoas.`);
      setCreatingAthlete(false);
      setFullName('');
      setDisplayName('');
      setNationality('');
      setBirthDate('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar atleta.');
    }
  };

  const handleCreatePerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/people', {
        method: 'POST',
        body: JSON.stringify({
          full_name: pFullName,
          nationality: pNationality || null,
        }),
      });
      setSuccess(`Pessoa ${pFullName} cadastrada.`);
      setCreatingPerson(false);
      setPFullName('');
      setPNationality('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar pessoa.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Pessoas e Atletas</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Identidade base separada dos papéis de atleta e presidente. Nenhuma estatística fictícia é criada.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCreatingPerson(true)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            Nova pessoa
          </button>
          <button
            type="button"
            onClick={() => setCreatingAthlete(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
          >
            Cadastrar atleta
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-slate-200/70 rounded-md">
          <button
            type="button"
            onClick={() => setTab('athletes')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
              tab === 'athletes' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Atletas ({athletes.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('people')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer transition-colors whitespace-nowrap ${
              tab === 'people' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Pessoas base ({people.length})
          </button>
        </div>
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome ou código..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md"
          />
        </div>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {tab === 'athletes' ? (
        loading ? (
          <div className="h-40 bg-white border border-slate-200 rounded-lg animate-pulse" />
        ) : athletes.length === 0 ? (
          <EmptyState
            title="Nenhum atleta cadastrado"
            description="Cadastre o primeiro atleta para poder vinculá-lo a elencos ou ao Draft de 2027."
            actionLabel="Cadastrar atleta"
            onAction={() => setCreatingAthlete(true)}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                  <th className="py-2.5 px-4">Código</th>
                  <th className="py-2.5 px-4">Nome</th>
                  <th className="py-2.5 px-4">Nacionalidade</th>
                  <th className="py-2.5 px-4">Draft</th>
                  <th className="py-2.5 px-4">Status</th>
                  <th className="py-2.5 px-4 text-right">Elencos ativos</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {athletes.map((a) => (
                  <tr key={a.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{a.athlete_code}</td>
                    <td className="py-2.5 px-4">
                      <div className="font-medium text-slate-900">{a.display_name}</div>
                      {a.full_name !== a.display_name && <div className="text-xs text-slate-500">{a.full_name}</div>}
                    </td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{a.nationality ?? '—'}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600 tabular-nums">
                      {a.draft_eligible ? `Elegível ${a.draft_year ?? ''}` : 'Não elegível'}
                    </td>
                    <td className={`py-2.5 px-4 text-xs font-medium ${statusTextColor(a.status)}`}>
                      {labelFor(ATHLETE_STATUS_LABELS, a.status)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                      {a.active_rosters_count ?? 0}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : people.length === 0 ? (
        <EmptyState
          title="Nenhuma pessoa cadastrada"
          description="Pessoas representam a identidade base para atletas, presidentes e futuros papéis."
          actionLabel="Nova pessoa"
          onAction={() => setCreatingPerson(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[640px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Código</th>
                <th className="py-2.5 px-4">Nome completo</th>
                <th className="py-2.5 px-4">Nacionalidade</th>
                <th className="py-2.5 px-4">Papéis vinculados</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {people.map((p) => {
                const roles = [
                  p.is_athlete ? 'Atleta' : null,
                  p.is_current_president ? 'Presidente' : null,
                ].filter(Boolean);
                return (
                  <tr key={p.id} className="hover:bg-slate-50">
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{p.person_code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{p.full_name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{p.nationality ?? '—'}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{roles.length ? roles.join(' · ') : 'Sem papel'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={creatingAthlete} title="Cadastrar atleta" onClose={() => setCreatingAthlete(false)}>
        <form onSubmit={handleCreateAthlete} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome completo</span>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Nome de exibição</span>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Nacionalidade</span>
              <input
                type="text"
                value={nationality}
                onChange={(e) => setNationality(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Data de nascimento</span>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Status inicial</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {Object.entries(ATHLETE_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex items-center gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={draftEligible}
                onChange={(e) => setDraftEligible(e.target.checked)}
              />
              Elegível ao Draft
            </label>
            {draftEligible && (
              <input
                type="number"
                value={draftYear}
                onChange={(e) => setDraftYear(e.target.value)}
                className="w-24 px-2 py-1 text-xs border border-slate-300 rounded-md"
              />
            )}
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreatingAthlete(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Salvar atleta
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={creatingPerson} title="Cadastrar pessoa" onClose={() => setCreatingPerson(false)}>
        <form onSubmit={handleCreatePerson} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome completo</span>
            <input
              type="text"
              required
              value={pFullName}
              onChange={(e) => setPFullName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nacionalidade</span>
            <input
              type="text"
              value={pNationality}
              onChange={(e) => setPNationality(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreatingPerson(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Salvar pessoa
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
