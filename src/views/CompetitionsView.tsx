import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest, formatDateTime } from '../lib/api';
import {
  COMPETITION_FORMAT_LABELS,
  labelFor,
  MATCH_FORMAT_LABELS,
  MATCH_STATUS_LABELS,
  STAGE_TYPE_LABELS,
  statusTextColor,
} from '../lib/labels';
import type {
  Competition,
  GameSandboxRecord,
  MatchRecord,
  Modality,
  Season,
} from '../lib/types';

interface CompetitionsViewProps {
  onMutated: () => void;
}

export function CompetitionsView({ onMutated }: CompetitionsViewProps) {
  const [competitions, setCompetitions] = useState<Competition[]>([]);
  const [matches, setMatches] = useState<MatchRecord[]>([]);
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [sandboxRecords, setSandboxRecords] = useState<GameSandboxRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [cCode, setCCode] = useState('');
  const [cName, setCName] = useState('');
  const [cModId, setCModId] = useState('');
  const [cSeasonId, setCSeasonId] = useState('');
  const [cFormat, setCFormat] = useState('PENDING_REGULATION');

  const [selectedComp, setSelectedComp] = useState<Competition | null>(null);
  const [stageName, setStageName] = useState('');
  const [stageType, setStageType] = useState('GROUP_STAGE');
  const [groupCode, setGroupCode] = useState('A');
  const [groupName, setGroupName] = useState('Grupo A');
  const [targetStageId, setTargetStageId] = useState('');

  const [matchStageId, setMatchStageId] = useState('');
  const [matchFormat, setMatchFormat] = useState('CUSTOM_PENDING');
  const [matchRound, setMatchRound] = useState('Rodada 1');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [cRes, mRes, modRes, sRes, gRes] = await Promise.all([
        apiRequest<{ data: Competition[] }>('/competitions'),
        apiRequest<{ data: MatchRecord[] }>('/matches'),
        apiRequest<{ data: Modality[] }>('/modalities'),
        apiRequest<{ data: Season[] }>('/seasons'),
        apiRequest<{ data: GameSandboxRecord[] }>('/game-isolation/records'),
      ]);
      setCompetitions(cRes.data);
      setMatches(mRes.data);
      setModalities(modRes.data);
      setSeasons(sRes.data);
      setSandboxRecords(gRes.data);
      if (!cModId && modRes.data[0]) setCModId(modRes.data[0].id);
      if (!cSeasonId && sRes.data[0]) setCSeasonId(sRes.data[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar competições.');
    } finally {
      setLoading(false);
    }
  }, [cModId, cSeasonId]);

  useEffect(() => {
    load();
  }, [load]);

  const openComp = async (comp: Competition) => {
    try {
      const detail = await apiRequest<{ data: Competition }>(`/competitions/${comp.id}`);
      setSelectedComp(detail.data);
      const firstStage = detail.data.stages?.[0]?.id ?? '';
      setTargetStageId(firstStage);
      setMatchStageId(firstStage);
      setMatchFormat(comp.format_type === 'PENDING_REGULATION' ? 'CUSTOM_PENDING' : 'SETS_BASED');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar detalhes da competição.');
    }
  };

  const handleCreateComp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/competitions', {
        method: 'POST',
        body: JSON.stringify({
          code: cCode,
          name: cName,
          modality_id: cModId,
          season_id: cSeasonId,
          format_type: cFormat,
        }),
      });
      setSuccess(`Competição ${cName} criada.`);
      setCreating(false);
      setCCode('');
      setCName('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar competição.');
    }
  };

  const handleAddStage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp) return;
    setError(null);
    try {
      await apiRequest(`/competitions/${selectedComp.id}/stages`, {
        method: 'POST',
        body: JSON.stringify({
          stage_order: (selectedComp.stages?.length ?? 0) + 1,
          name: stageName,
          stage_type: stageType,
        }),
      });
      setStageName('');
      await openComp(selectedComp);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar fase.');
    }
  };

  const handleAddGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp || !targetStageId) return;
    setError(null);
    try {
      await apiRequest(`/competitions/stages/${targetStageId}/groups`, {
        method: 'POST',
        body: JSON.stringify({ code: groupCode, name: groupName }),
      });
      setGroupCode('');
      setGroupName('');
      await openComp(selectedComp);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar grupo.');
    }
  };

  const handleAddMatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedComp || !matchStageId) return;
    setError(null);
    try {
      await apiRequest('/matches', {
        method: 'POST',
        body: JSON.stringify({
          competition_id: selectedComp.id,
          stage_id: matchStageId,
          round_label: matchRound,
          match_format_type: matchFormat,
        }),
      });
      setSuccess('Partida agendada na base oficial.');
      await openComp(selectedComp);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao agendar partida.');
    }
  };

  const testGameBlock = async (matchId: string) => {
    setError(null);
    setSuccess(null);
    try {
      await apiRequest(`/matches/${matchId}/result`, {
        method: 'POST',
        headers: { 'X-Source-System': 'KNIGHT_LEAGUE_GAME' },
        body: JSON.stringify({ result_payload: { simulated: true } }),
      });
    } catch (err) {
      setSuccess(
        `Proteção confirmada: ${err instanceof Error ? err.message : 'Sobrescrita do Knight League Game bloqueada (HTTP 403).'}`
      );
      onMutated();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Competições, Fases, Grupos e Partidas</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Suporte a múltiplos formatos de partida por modalidade e proteção contra sobrescrita do Knight League Game.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
        >
          Nova competição
        </button>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      {loading ? (
        <div className="h-40 bg-white border border-slate-200 rounded-lg animate-pulse" />
      ) : competitions.length === 0 ? (
        <EmptyState
          title="Nenhuma competição registrada"
          description="Crie uma competição oficial vinculada a uma das 12 modalidades para estruturar fases, grupos e partidas."
          actionLabel="Nova competição"
          onAction={() => setCreating(true)}
        />
      ) : (
        <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Código</th>
                <th className="py-2.5 px-4">Competição</th>
                <th className="py-2.5 px-4">Modalidade</th>
                <th className="py-2.5 px-4">Formato</th>
                <th className="py-2.5 px-4 text-right">Fases</th>
                <th className="py-2.5 px-4 text-right">Partidas</th>
                <th className="py-2.5 px-4 text-right">Ação</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {competitions.map((comp) => (
                <tr key={comp.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{comp.code}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{comp.name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{comp.modality_name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {labelFor(COMPETITION_FORMAT_LABELS, comp.format_type)}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{comp.stages_count ?? 0}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{comp.matches_count ?? 0}</td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openComp(comp)}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer"
                    >
                      Estruturar
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {matches.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">Partidas oficiais recentes</h2>
          </div>
          <table className="w-full text-sm min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
                <th className="py-2.5 px-4">Código</th>
                <th className="py-2.5 px-4">Competição / Fase</th>
                <th className="py-2.5 px-4">Formato</th>
                <th className="py-2.5 px-4">Status</th>
                <th className="py-2.5 px-4 text-right">Isolamento</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {matches.map((mt) => (
                <tr key={mt.id} className="hover:bg-slate-50">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{mt.match_code}</td>
                  <td className="py-2.5 px-4">
                    <div className="font-medium text-slate-900">{mt.competition_name}</div>
                    <div className="text-xs text-slate-500">
                      {mt.stage_name} {mt.round_label ? `· ${mt.round_label}` : ''}
                    </div>
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {labelFor(MATCH_FORMAT_LABELS, mt.match_format_type)}
                  </td>
                  <td className={`py-2.5 px-4 text-xs font-medium ${statusTextColor(mt.status)}`}>
                    {labelFor(MATCH_STATUS_LABELS, mt.status)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => testGameBlock(mt.id)}
                      className="text-xs font-medium text-[#B91C1C] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Testar bloqueio do Game
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      {sandboxRecords.length > 0 && (
        <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
          <div className="px-5 py-3.5 border-b border-slate-200">
            <h2 className="text-sm font-semibold text-slate-900">
              Registros isolados do Knight League Game ({sandboxRecords.length})
            </h2>
            <p className="text-xs text-slate-500">
              Armazenados separadamente sem modificar resultados oficiais.
            </p>
          </div>
          <table className="w-full text-xs">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
              <tr>
                <th className="py-2 px-4 text-left">Referência externa</th>
                <th className="py-2 px-4 text-left">Modalidade</th>
                <th className="py-2 px-4 text-left">Recebido em</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {sandboxRecords.map((rec) => (
                <tr key={rec.id}>
                  <td className="py-2 px-4 font-mono">{rec.external_match_ref}</td>
                  <td className="py-2 px-4">{rec.modality_name}</td>
                  <td className="py-2 px-4 text-slate-500 tabular-nums">{formatDateTime(rec.received_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}

      <Modal open={creating} title="Nova competição oficial" onClose={() => setCreating(false)}>
        <form onSubmit={handleCreateComp} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Código único</span>
              <input
                type="text"
                required
                placeholder="CMP-2027-01"
                value={cCode}
                onChange={(e) => setCCode(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Formato</span>
              <select
                value={cFormat}
                onChange={(e) => setCFormat(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {Object.entries(COMPETITION_FORMAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome da competição</span>
            <input
              type="text"
              required
              value={cName}
              onChange={(e) => setCName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Modalidade</span>
              <select
                value={cModId}
                onChange={(e) => setCModId(e.target.value)}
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
                value={cSeasonId}
                onChange={(e) => setCSeasonId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {seasons.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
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
              Salvar competição
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedComp)}
        title={selectedComp?.name ?? ''}
        subtitle={selectedComp ? `${selectedComp.modality_name} · ${selectedComp.season_name}` : ''}
        onClose={() => setSelectedComp(null)}
        wide
      >
        <div className="space-y-6">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Fases e grupos</h3>
            {selectedComp?.stages && selectedComp.stages.length > 0 ? (
              <div className="mt-3 divide-y divide-slate-200 border border-slate-200 rounded-md">
                {selectedComp.stages.map((stg) => (
                  <div key={stg.id} className="p-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-900">
                        {stg.stage_order}. {stg.name}
                      </span>
                      <span className="text-xs text-slate-500">{labelFor(STAGE_TYPE_LABELS, stg.stage_type)}</span>
                    </div>
                    {stg.groups.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-3 text-xs text-slate-600">
                        {stg.groups.map((g) => (
                          <span key={g.id}>
                            {g.code} ({g.name})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-slate-500 mt-2">Nenhuma fase adicionada ainda.</p>
            )}

            <form onSubmit={handleAddStage} className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                required
                placeholder="Nome da fase"
                value={stageName}
                onChange={(e) => setStageName(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md"
              />
              <select
                value={stageType}
                onChange={(e) => setStageType(e.target.value)}
                className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
              >
                {Object.entries(STAGE_TYPE_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                className="px-3 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
              >
                Adicionar fase
              </button>
            </form>
          </div>

          {selectedComp?.stages && selectedComp.stages.length > 0 && (
            <>
              <form onSubmit={handleAddGroup} className="pt-5 border-t border-slate-200 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Adicionar grupo</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={targetStageId}
                    onChange={(e) => setTargetStageId(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {selectedComp.stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    required
                    placeholder="Código (A)"
                    value={groupCode}
                    onChange={(e) => setGroupCode(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                  <input
                    type="text"
                    required
                    placeholder="Nome (Grupo A)"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
                  >
                    Criar grupo
                  </button>
                </div>
              </form>

              <form onSubmit={handleAddMatch} className="pt-5 border-t border-slate-200 space-y-2">
                <h3 className="text-sm font-semibold text-slate-900">Agendar partida oficial</h3>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <select
                    value={matchStageId}
                    onChange={(e) => setMatchStageId(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {selectedComp.stages.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name}
                      </option>
                    ))}
                  </select>
                  <select
                    value={matchFormat}
                    onChange={(e) => setMatchFormat(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md bg-white"
                  >
                    {Object.entries(MATCH_FORMAT_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    placeholder="Rótulo (Rodada 1)"
                    value={matchRound}
                    onChange={(e) => setMatchRound(e.target.value)}
                    className="px-3 py-2 text-xs border border-slate-300 rounded-md"
                  />
                  <button
                    type="submit"
                    className="px-3 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
                  >
                    Agendar partida
                  </button>
                </div>
              </form>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
