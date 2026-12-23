import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import { labelFor, SQUAD_ROLE_LABELS } from '../lib/labels';
import type { Athlete, Modality, ModalityPosition, Roster, Season, Team } from '../lib/types';

interface RostersViewProps {
  onMutated: () => void;
}

export function RostersView({ onMutated }: RostersViewProps) {
  const [rosters, setRosters] = useState<Roster[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [teamId, setTeamId] = useState('');
  const [modalityId, setModalityId] = useState('');
  const [seasonId, setSeasonId] = useState('');

  const [selectedRoster, setSelectedRoster] = useState<Roster | null>(null);
  const [positions, setPositions] = useState<ModalityPosition[]>([]);
  const [entryAthleteId, setEntryAthleteId] = useState('');
  const [entryPosId, setEntryPosId] = useState('');
  const [entryRole, setEntryRole] = useState('STARTER');
  const [entryJersey, setEntryJersey] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [rRes, tRes, mRes, sRes, aRes] = await Promise.all([
        apiRequest<{ data: Roster[] }>('/rosters'),
        apiRequest<{ data: Team[] }>('/teams'),
        apiRequest<{ data: Modality[] }>('/modalities'),
        apiRequest<{ data: Season[] }>('/seasons'),
        apiRequest<{ data: Athlete[] }>('/athletes'),
      ]);
      setRosters(rRes.data);
      setTeams(tRes.data);
      setModalities(mRes.data);
      setSeasons(sRes.data);
      setAthletes(aRes.data);
      if (!teamId && tRes.data[0]) setTeamId(tRes.data[0].id);
      if (!modalityId && mRes.data[0]) setModalityId(mRes.data[0].id);
      if (!seasonId && sRes.data[0]) setSeasonId(sRes.data[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar elencos.');
    } finally {
      setLoading(false);
    }
  }, [teamId, modalityId, seasonId]);

  useEffect(() => {
    load();
  }, [load]);

  const openRoster = async (roster: Roster) => {
    setError(null);
    try {
      const [detail, posRes] = await Promise.all([
        apiRequest<{ data: Roster }>(`/rosters/${roster.id}`),
        apiRequest<{ data: ModalityPosition[] }>(`/modalities/${roster.modality_id}/positions`),
      ]);
      setSelectedRoster(detail.data);
      setPositions(posRes.data);
      setEntryAthleteId(athletes[0]?.id ?? '');
      setEntryPosId(posRes.data[0]?.id ?? '');
      setEntryJersey('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao abrir elenco.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/rosters', {
        method: 'POST',
        body: JSON.stringify({ team_id: teamId, modality_id: modalityId, season_id: seasonId }),
      });
      setSuccess('Elenco criado com sucesso.');
      setCreating(false);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar elenco.');
    }
  };

  const handleAddEntry = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoster || !entryAthleteId) return;
    setError(null);
    try {
      await apiRequest(`/rosters/${selectedRoster.id}/entries`, {
        method: 'POST',
        body: JSON.stringify({
          athlete_id: entryAthleteId,
          primary_position_id: entryPosId || null,
          jersey_number: entryJersey === '' ? null : Number(entryJersey),
          squad_role: entryRole,
        }),
      });
      setSuccess('Atleta vinculado ao elenco.');
      await openRoster(selectedRoster);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao vincular atleta.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Elencos e Posições</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Elencos únicos por equipe, modalidade e temporada. Posições validadas contra a modalidade.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
        >
          Criar elenco
        </button>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <div className="h-40 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : rosters.length === 0 ? (
        <EmptyState
          title="Nenhum elenco criado"
          description="Crie um elenco vinculando uma das 48 equipes a uma modalidade e temporada."
          actionLabel="Criar elenco"
          onAction={() => setCreating(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Código</th>
                <th className="py-2.5 px-4">Equipe</th>
                <th className="py-2.5 px-4">Modalidade</th>
                <th className="py-2.5 px-4">Temporada</th>
                <th className="py-2.5 px-4 text-right">Atletas ativos</th>
                <th className="py-2.5 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rosters.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.code}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{r.team_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{r.modality_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600 tabular-nums">{r.season_name}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs text-slate-800">
                    {r.active_athletes_count ?? 0}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openRoster(r)}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Gerenciar atletas
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal open={creating} title="Criar novo elenco" onClose={() => setCreating(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Equipe</span>
            <select
              value={teamId}
              onChange={(e) => setTeamId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} — {t.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Modalidade</span>
            <select
              value={modalityId}
              onChange={(e) => setModalityId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Temporada</span>
            <select
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {seasons.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreating(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Criar elenco
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedRoster)}
        title={selectedRoster?.name ?? ''}
        subtitle="Um atleta não pode estar ativo em duas equipes na mesma modalidade e temporada."
        onClose={() => setSelectedRoster(null)}
        wide
      >
        {selectedRoster?.entries && selectedRoster.entries.length > 0 ? (
          <table className="w-full text-xs border border-slate-200 rounded-md overflow-hidden">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 px-3 text-left">Camisa</th>
                <th className="py-2 px-3 text-left">Atleta</th>
                <th className="py-2 px-3 text-left">Posição</th>
                <th className="py-2 px-3 text-left">Função</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {selectedRoster.entries.map((entry) => (
                <tr key={entry.id}>
                  <td className="py-2 px-3 font-mono tabular-nums">{entry.jersey_number ?? '—'}</td>
                  <td className="py-2 px-3 font-medium text-slate-900">{entry.athlete_name}</td>
                  <td className="py-2 px-3 text-slate-600">{entry.primary_position_name ?? 'Pendente'}</td>
                  <td className="py-2 px-3 text-slate-600">{labelFor(SQUAD_ROLE_LABELS, entry.squad_role)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-xs text-slate-500">Nenhum atleta vinculado a este elenco ainda.</p>
        )}

        <form onSubmit={handleAddEntry} className="mt-6 pt-5 border-t border-slate-200 space-y-3">
          <h3 className="text-sm font-semibold text-slate-900">Vincular atleta</h3>
          {athletes.length === 0 ? (
            <p className="text-xs text-slate-500">Cadastre atletas na seção Pessoas & Atletas antes de vincular.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <select
                value={entryAthleteId}
                onChange={(e) => setEntryAthleteId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {athletes.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.athlete_code} — {a.display_name}
                  </option>
                ))}
              </select>
              <select
                value={entryPosId}
                onChange={(e) => setEntryPosId(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                <option value="">Sem posição definida</option>
                {positions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.abbreviation} — {p.name}
                  </option>
                ))}
              </select>
              <select
                value={entryRole}
                onChange={(e) => setEntryRole(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {Object.entries(SQUAD_ROLE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                max={999}
                placeholder="Número (opcional)"
                value={entryJersey}
                onChange={(e) => setEntryJersey(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
            </div>
          )}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={athletes.length === 0}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer disabled:opacity-50"
            >
              Adicionar ao elenco
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
