import { useCallback, useEffect, useState } from 'react';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import {
  labelFor,
  MATCH_FORMAT_LABELS,
  REGULATION_STATUS_LABELS,
  statusTextColor,
} from '../lib/labels';
import type { Modality, ModalityPosition } from '../lib/types';

interface ModalitiesViewProps {
  onMutated: () => void;
}

export function ModalitiesView({ onMutated }: ModalitiesViewProps) {
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [selected, setSelected] = useState<Modality | null>(null);
  const [positions, setPositions] = useState<ModalityPosition[]>([]);

  // Edit modality form
  const [editName, setEditName] = useState('');
  const [editCategory, setEditCategory] = useState('');
  const [editFormat, setEditFormat] = useState('CUSTOM_PENDING');
  const [editStatus, setEditStatus] = useState('PENDING');
  const [editMin, setEditMin] = useState('');
  const [editMax, setEditMax] = useState('');
  const [editDescription, setEditDescription] = useState('');

  // New position form
  const [posCode, setPosCode] = useState('');
  const [posName, setPosName] = useState('');
  const [posAbbr, setPosAbbr] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ data: Modality[] }>('/modalities');
      setModalities(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar modalidades.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openModal = async (mod: Modality) => {
    setSelected(mod);
    setEditName(mod.name);
    setEditCategory(mod.category);
    setEditFormat(mod.match_format_type);
    setEditStatus(mod.regulation_status);
    setEditMin(mod.roster_min_size !== null ? String(mod.roster_min_size) : '');
    setEditMax(mod.roster_max_size !== null ? String(mod.roster_max_size) : '');
    setEditDescription(mod.description ?? '');
    setPosCode('');
    setPosName('');
    setPosAbbr('');
    try {
      const res = await apiRequest<{ data: ModalityPosition[] }>(`/modalities/${mod.id}/positions`);
      setPositions(res.data);
    } catch {
      setPositions([]);
    }
  };

  const handleSaveModality = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/modalities/${selected.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          category: editCategory,
          match_format_type: editFormat,
          regulation_status: editStatus,
          roster_min_size: editMin === '' ? null : Number(editMin),
          roster_max_size: editMax === '' ? null : Number(editMax),
          description: editDescription || null,
          is_provisional: editStatus === 'PENDING',
        }),
      });
      setSuccess(`Modalidade ${selected.code} atualizada.`);
      setSelected(null);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar modalidade.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddPosition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected) return;
    setError(null);
    try {
      await apiRequest(`/modalities/${selected.id}/positions`, {
        method: 'POST',
        body: JSON.stringify({
          code: posCode,
          name: posName,
          abbreviation: posAbbr,
          slot_order: positions.length + 1,
        }),
      });
      const res = await apiRequest<{ data: ModalityPosition[] }>(`/modalities/${selected.id}/positions`);
      setPositions(res.data);
      setPosCode('');
      setPosName('');
      setPosAbbr('');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar posicao.');
    }
  };

  const handleDeletePosition = async (posId: string) => {
    if (!selected) return;
    setError(null);
    try {
      await apiRequest(`/modalities/${selected.id}/positions/${posId}`, { method: 'DELETE' });
      const res = await apiRequest<{ data: ModalityPosition[] }>(`/modalities/${selected.id}/positions`);
      setPositions(res.data);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nao foi possivel remover a posicao (pode estar em uso em um elenco).');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-baseline justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">12 Modalidades Oficiais</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Cada modalidade define seu próprio formato de partida e catálogo de posições. Engines de simulação não implementadas.
          </p>
        </div>
        <span className="text-xs text-slate-500 font-mono tabular-nums">{modalities.length} / 12 registradas</span>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm min-w-[760px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
              <th className="py-2.5 px-4">Código</th>
              <th className="py-2.5 px-4">Modalidade</th>
              <th className="py-2.5 px-4">Formato de partida</th>
              <th className="py-2.5 px-4">Regulamento</th>
              <th className="py-2.5 px-4 text-right">Posições</th>
              <th className="py-2.5 px-4 text-right">Elencos</th>
              <th className="py-2.5 px-4 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 6 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={7} className="py-3 px-4">
                    <div className="h-5 bg-slate-100 rounded animate-pulse" />
                  </td>
                </tr>
              ))
            ) : (
              modalities.map((mod) => (
                <tr key={mod.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">{mod.code}</td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{mod.name}</div>
                    <div className="text-xs text-slate-500">Engine: não implementada</div>
                  </td>
                  <td className="py-3 px-4 text-xs text-slate-700">
                    {labelFor(MATCH_FORMAT_LABELS, mod.match_format_type)}
                  </td>
                  <td className={`py-3 px-4 text-xs font-medium ${statusTextColor(mod.regulation_status)}`}>
                    {labelFor(REGULATION_STATUS_LABELS, mod.regulation_status)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                    {mod.positions_count ?? 0}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums text-xs text-slate-700">
                    {mod.rosters_count ?? 0}
                  </td>
                  <td className="py-3 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openModal(mod)}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Editar / Posições
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Modal
        open={Boolean(selected)}
        title={selected ? `Configurar ${selected.code}` : ''}
        subtitle="Edite o formato de disputa, status do regulamento e posições permitidas para elencos."
        onClose={() => setSelected(null)}
        wide
      >
        <form onSubmit={handleSaveModality} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Nome oficial</span>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Categoria</span>
              <input
                type="text"
                value={editCategory}
                onChange={(e) => setEditCategory(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Formato de partida</span>
              <select
                value={editFormat}
                onChange={(e) => setEditFormat(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#1D4ED8]"
              >
                {Object.entries(MATCH_FORMAT_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Status do regulamento</span>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#1D4ED8]"
              >
                {Object.entries(REGULATION_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Mínimo no elenco (opcional)</span>
              <input
                type="number"
                min={0}
                value={editMin}
                onChange={(e) => setEditMin(e.target.value)}
                placeholder="Pendente"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Máximo no elenco (opcional)</span>
              <input
                type="number"
                min={0}
                value={editMax}
                onChange={(e) => setEditMax(e.target.value)}
                placeholder="Pendente"
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Descrição e observações</span>
            <textarea
              rows={2}
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:border-[#1D4ED8]"
            />
          </label>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Salvando...' : 'Salvar alterações'}
            </button>
          </div>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Posições da modalidade</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            O banco valida automaticamente se a posição atribuída no elenco pertence a esta modalidade.
          </p>

          {positions.length > 0 ? (
            <table className="w-full text-xs mt-3 border border-slate-200 rounded-md overflow-hidden">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 px-3 text-left">Código</th>
                  <th className="py-2 px-3 text-left">Sigla</th>
                  <th className="py-2 px-3 text-left">Nome</th>
                  <th className="py-2 px-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {positions.map((pos) => (
                  <tr key={pos.id}>
                    <td className="py-2 px-3 font-mono">{pos.code}</td>
                    <td className="py-2 px-3 font-mono">{pos.abbreviation}</td>
                    <td className="py-2 px-3">{pos.name}</td>
                    <td className="py-2 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleDeletePosition(pos.id)}
                        className="text-red-700 hover:underline cursor-pointer"
                      >
                        Remover
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-500 mt-3">Nenhuma posição cadastrada ainda para esta modalidade.</p>
          )}

          <form onSubmit={handleAddPosition} className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              required
              placeholder="Código (ex: ALA)"
              value={posCode}
              onChange={(e) => setPosCode(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <input
              type="text"
              required
              placeholder="Sigla (ex: AL)"
              value={posAbbr}
              onChange={(e) => setPosAbbr(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <input
              type="text"
              required
              placeholder="Nome completo"
              value={posName}
              onChange={(e) => setPosName(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer"
            >
              Adicionar posição
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
