import { useCallback, useEffect, useState } from 'react';
import { EmptyState } from '../components/EmptyState';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import type { Modality, RatingDefinition, StatMetricDefinition } from '../lib/types';

interface RatingsStatsViewProps {
  onMutated: () => void;
}

export function RatingsStatsView({ onMutated }: RatingsStatsViewProps) {
  const [ratings, setRatings] = useState<RatingDefinition[]>([]);
  const [stats, setStats] = useState<StatMetricDefinition[]>([]);
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creatingRating, setCreatingRating] = useState(false);
  const [rCode, setRCode] = useState('');
  const [rName, setRName] = useState('');
  const [rScope, setRScope] = useState<'ATHLETE' | 'TEAM'>('ATHLETE');

  const [creatingStat, setCreatingStat] = useState(false);
  const [sCode, setSCode] = useState('');
  const [sName, setSName] = useState('');
  const [sModId, setSModId] = useState('');
  const [sUnit, setSUnit] = useState('un');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rRes, sRes, mRes] = await Promise.all([
        apiRequest<{ data: RatingDefinition[] }>('/ratings-stats/ratings/definitions'),
        apiRequest<{ data: StatMetricDefinition[] }>('/ratings-stats/stats/definitions'),
        apiRequest<{ data: Modality[] }>('/modalities'),
      ]);
      setRatings(rRes.data);
      setStats(sRes.data);
      setModalities(mRes.data);
      if (!sModId && mRes.data[0]) setSModId(mRes.data[0].id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar definições.');
    }
  }, [sModId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateRating = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/ratings-stats/ratings/definitions', {
        method: 'POST',
        body: JSON.stringify({
          code: rCode,
          name: rName,
          scope: rScope,
          formula_status: 'PENDING_DEFINITION',
        }),
      });
      setSuccess('Definição de rating registrada sem valores fictícios.');
      setCreatingRating(false);
      setRCode('');
      setRName('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar definição de rating.');
    }
  };

  const handleCreateStat = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/ratings-stats/stats/definitions', {
        method: 'POST',
        body: JSON.stringify({
          code: sCode,
          name: sName,
          modality_id: sModId,
          entity_scope: 'ATHLETE',
          unit: sUnit,
          status: 'PENDING_DEFINITION',
        }),
      });
      setSuccess('Definição de métrica estatística registrada.');
      setCreatingStat(false);
      setSCode('');
      setSName('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar definição estatística.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Ratings e Estatísticas</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Entidades estruturadas prontas para receber fórmulas e registros oficiais futuros. Zero números inventados no banco.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setCreatingRating(true)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md cursor-pointer whitespace-nowrap"
          >
            Definir rating
          </button>
          <button
            type="button"
            onClick={() => setCreatingStat(true)}
            className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer whitespace-nowrap"
          >
            Definir métrica
          </button>
        </div>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Definições de rating</h2>
        {ratings.length === 0 ? (
          <EmptyState
            title="Nenhuma fórmula de rating cadastrada"
            description="As tabelas rating_definitions e rating_snapshots estão prontas para quando os critérios oficiais forem aprovados."
            actionLabel="Definir rating"
            onAction={() => setCreatingRating(true)}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Código</th>
                  <th className="py-2.5 px-4">Nome</th>
                  <th className="py-2.5 px-4">Escopo</th>
                  <th className="py-2.5 px-4">Fórmula</th>
                  <th className="py-2.5 px-4 text-right">Snapshots</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {ratings.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 px-4 font-mono text-xs">{r.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{r.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{r.scope === 'ATHLETE' ? 'Atleta' : 'Equipe'}</td>
                    <td className="py-2.5 px-4 text-xs text-[#B45309]">{r.formula_status === 'PENDING_DEFINITION' ? 'Pendente' : r.formula_status}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{r.snapshots_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-slate-900">Definições de métricas estatísticas</h2>
        {stats.length === 0 ? (
          <EmptyState
            title="Nenhuma métrica estatística definida"
            description="As tabelas stat_metric_definitions e stat_records estão preparadas para métricas específicas de cada uma das 12 modalidades."
            actionLabel="Definir métrica"
            onAction={() => setCreatingStat(true)}
          />
        ) : (
          <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Código</th>
                  <th className="py-2.5 px-4">Métrica</th>
                  <th className="py-2.5 px-4">Modalidade</th>
                  <th className="py-2.5 px-4">Unidade</th>
                  <th className="py-2.5 px-4 text-right">Registros</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {stats.map((s) => (
                  <tr key={s.id}>
                    <td className="py-2.5 px-4 font-mono text-xs">{s.code}</td>
                    <td className="py-2.5 px-4 font-medium text-slate-900">{s.name}</td>
                    <td className="py-2.5 px-4 text-xs text-slate-600">{s.modality_name}</td>
                    <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{s.unit}</td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-xs">{s.records_count}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={creatingRating} title="Nova definição de rating" onClose={() => setCreatingRating(false)}>
        <form onSubmit={handleCreateRating} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Código</span>
              <input
                type="text"
                required
                placeholder="KL-OVR"
                value={rCode}
                onChange={(e) => setRCode(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Escopo</span>
              <select
                value={rScope}
                onChange={(e) => setRScope(e.target.value as 'ATHLETE' | 'TEAM')}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="ATHLETE">Atleta</option>
                <option value="TEAM">Equipe</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome do índice</span>
            <input
              type="text"
              required
              value={rName}
              onChange={(e) => setRName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreatingRating(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Registrar
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={creatingStat} title="Nova métrica estatística" onClose={() => setCreatingStat(false)}>
        <form onSubmit={handleCreateStat} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Código</span>
              <input
                type="text"
                required
                placeholder="PTS-GAME"
                value={sCode}
                onChange={(e) => setSCode(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Unidade</span>
              <input
                type="text"
                required
                placeholder="pts, s, %"
                value={sUnit}
                onChange={(e) => setSUnit(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome</span>
            <input
              type="text"
              required
              value={sName}
              onChange={(e) => setSName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Modalidade</span>
            <select
              value={sModId}
              onChange={(e) => setSModId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              {modalities.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.code} — {m.name}
                </option>
              ))}
            </select>
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreatingStat(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Registrar
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
