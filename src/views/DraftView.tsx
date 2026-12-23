import { useCallback, useEffect, useState } from 'react';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import { DRAFT_STATUS_LABELS, labelFor, statusTextColor } from '../lib/labels';
import type { Athlete, DraftEvent, DraftPick, Team } from '../lib/types';

interface DraftViewProps {
  onMutated: () => void;
}

export function DraftView({ onMutated }: DraftViewProps) {
  const [event, setEvent] = useState<DraftEvent | null>(null);
  const [picks, setPicks] = useState<DraftPick[]>([]);
  const [teams, setTeams] = useState<Team[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [editingPick, setEditingPick] = useState<DraftPick | null>(null);
  const [nextTeamId, setNextTeamId] = useState('');
  const [nextAthleteId, setNextAthleteId] = useState('');
  const [pickNotes, setPickNotes] = useState('');

  const [swapA, setSwapA] = useState('');
  const [swapB, setSwapB] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [dRes, tRes, aRes] = await Promise.all([
        apiRequest<{ data: { event: DraftEvent; picks: DraftPick[] } }>('/draft/2027'),
        apiRequest<{ data: Team[] }>('/teams'),
        apiRequest<{ data: Athlete[] }>('/athletes'),
      ]);
      setEvent(dRes.data.event);
      setPicks(dRes.data.picks);
      setTeams(tRes.data);
      setAthletes(aRes.data);
      if (!swapA && dRes.data.picks[0]) setSwapA(dRes.data.picks[0].id);
      if (!swapB && dRes.data.picks[1]) setSwapB(dRes.data.picks[1].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar Draft 2027.');
    } finally {
      setLoading(false);
    }
  }, [swapA, swapB]);

  useEffect(() => {
    load();
  }, [load]);

  const openPick = (pk: DraftPick) => {
    setEditingPick(pk);
    setNextTeamId(pk.current_team_id);
    setNextAthleteId(pk.selected_athlete_id ?? '');
    setPickNotes(pk.notes ?? '');
  };

  const handleSavePick = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingPick) return;
    setError(null);
    try {
      await apiRequest(`/draft/picks/${editingPick.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          current_team_id: nextTeamId,
          selected_athlete_id: nextAthleteId || null,
          notes: pickNotes || null,
        }),
      });
      setSuccess(`Escolha #${editingPick.overall_pick} atualizada preservando a equipe original.`);
      setEditingPick(null);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar escolha.');
    }
  };

  const handleSwap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!swapA || !swapB || swapA === swapB) return;
    setError(null);
    try {
      await apiRequest('/draft/2027/swap', {
        method: 'POST',
        body: JSON.stringify({ pick_a_id: swapA, pick_b_id: swapB, reason: 'Ajuste de ordem via console' }),
      });
      setSuccess('Posições trocadas na ordem do Draft 2027.');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao permutar escolhas.');
    }
  };

  const tradedCount = picks.filter((p) => p.was_traded).length;
  const assignedCount = picks.filter((p) => Boolean(p.selected_athlete_id)).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">{event?.name ?? 'Draft 2027'}</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Ordem provisória da Rodada 1 com 48 escolhas. Trades preservam a equipe de origem.
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs text-slate-600 tabular-nums">
          <span>Status: {labelFor(DRAFT_STATUS_LABELS, event?.status)}</span>
          <span aria-hidden="true">·</span>
          <span>{tradedCount} trocadas</span>
          <span aria-hidden="true">·</span>
          <span>{assignedCount} selecionadas</span>
        </div>
      </div>

      {/* Quick swap bar */}
      <form
        onSubmit={handleSwap}
        className="bg-white border border-slate-200 rounded-lg p-4 flex flex-wrap items-end gap-3"
      >
        <label className="flex-1 min-w-[180px]">
          <span className="text-xs font-medium text-slate-700">Escolha A</span>
          <select
            value={swapA}
            onChange={(e) => setSwapA(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
          >
            {picks.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.overall_pick} — {p.current_team_code} ({p.current_team_name})
              </option>
            ))}
          </select>
        </label>
        <label className="flex-1 min-w-[180px]">
          <span className="text-xs font-medium text-slate-700">Escolha B</span>
          <select
            value={swapB}
            onChange={(e) => setSwapB(e.target.value)}
            className="mt-1 w-full px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
          >
            {picks.map((p) => (
              <option key={p.id} value={p.id}>
                #{p.overall_pick} — {p.current_team_code} ({p.current_team_name})
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
        >
          Permutar equipes
        </button>
      </form>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
              <th className="py-2.5 px-4 w-20">Pick</th>
              <th className="py-2.5 px-4">Equipe atual</th>
              <th className="py-2.5 px-4">Equipe original</th>
              <th className="py-2.5 px-4">Atleta selecionado</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={6} className="py-3 px-4">
                    <div className="h-5 bg-slate-100 rounded animate-pulse" />
                  </td>
                </tr>
              ))
            ) : (
              picks.map((pk) => (
                <tr key={pk.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono tabular-nums text-xs font-semibold text-slate-900">
                    #{String(pk.overall_pick).padStart(2, '0')}
                  </td>
                  <td className="py-2.5 px-4">
                    <span className="font-mono text-xs text-slate-500 mr-2">{pk.current_team_code}</span>
                    <span className="font-medium text-slate-900">{pk.current_team_name}</span>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {pk.was_traded ? `${pk.original_team_code} · ${pk.original_team_name}` : 'Mesma equipe'}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">
                    {pk.selected_athlete_name ?? 'Em aberto'}
                  </td>
                  <td className={`py-2.5 px-4 text-xs font-medium ${statusTextColor(pk.status)}`}>
                    {labelFor(DRAFT_STATUS_LABELS, pk.status)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openPick(pk)}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Editar / Trade
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(editingPick)}
        title={editingPick ? `Escolha #${editingPick.overall_pick} (Rodada ${editingPick.round_number})` : ''}
        subtitle={editingPick ? `Origem preservada: ${editingPick.original_team_code} — ${editingPick.original_team_name}` : ''}
        onClose={() => setEditingPick(null)}
      >
        <form onSubmit={handleSavePick} className="space-y-4">
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Equipe detentora atual</span>
            <select
              value={nextTeamId}
              onChange={(e) => setNextTeamId(e.target.value)}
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
            <span className="text-xs font-medium text-slate-700">Atleta selecionado (opcional)</span>
            <select
              value={nextAthleteId}
              onChange={(e) => setNextAthleteId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">Manter em aberto</option>
              {athletes.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.athlete_code} — {a.display_name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Observações</span>
            <textarea
              rows={2}
              value={pickNotes}
              onChange={(e) => setPickNotes(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditingPick(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Salvar escolha
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
