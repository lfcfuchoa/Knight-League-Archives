import { Search } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest } from '../lib/api';
import { labelFor, statusTextColor, TEAM_STATUS_LABELS } from '../lib/labels';
import type { PresidentRecord, Team } from '../lib/types';

interface TeamsViewProps {
  onMutated: () => void;
}

export function TeamsView({ onMutated }: TeamsViewProps) {
  const [teams, setTeams] = useState<Team[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newShort, setNewShort] = useState('');
  const [newCity, setNewCity] = useState('');
  const [newCountry, setNewCountry] = useState('');

  const [editing, setEditing] = useState<Team | null>(null);
  const [editName, setEditName] = useState('');
  const [editShort, setEditShort] = useState('');
  const [editCity, setEditCity] = useState('');
  const [editCountry, setEditCountry] = useState('');
  const [editStatus, setEditStatus] = useState('PENDING_SETUP');
  const [presHistory, setPresHistory] = useState<PresidentRecord[]>([]);
  const [presName, setPresName] = useState('');
  const [presTitle, setPresTitle] = useState('Presidente');
  const [presStart, setPresStart] = useState(new Date().toISOString().slice(0, 10));

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('search', search.trim());
      if (statusFilter) qs.set('status', statusFilter);
      const res = await apiRequest<{ data: Team[] }>(`/teams${qs.toString() ? `?${qs.toString()}` : ''}`);
      setTeams(res.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar equipes.');
    } finally {
      setLoading(false);
    }
  }, [search, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const openEdit = async (team: Team) => {
    setEditing(team);
    setEditName(team.name);
    setEditShort(team.short_name);
    setEditCity(team.city ?? '');
    setEditCountry(team.country ?? '');
    setEditStatus(team.status);
    setPresName('');
    setPresTitle('Presidente');
    try {
      const res = await apiRequest<{ data: PresidentRecord[] }>(`/teams/${team.id}/presidents`);
      setPresHistory(res.data);
    } catch {
      setPresHistory([]);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/teams', {
        method: 'POST',
        body: JSON.stringify({
          code: newCode,
          name: newName,
          short_name: newShort,
          city: newCity || null,
          country: newCountry || null,
          status: 'PENDING_SETUP',
          is_official: true,
          is_provisional: false,
        }),
      });
      setSuccess(`Equipe ${newCode.toUpperCase()} cadastrada.`);
      setCreating(false);
      setNewCode('');
      setNewName('');
      setNewShort('');
      setNewCity('');
      setNewCountry('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao cadastrar equipe.');
    }
  };

  const handleUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError(null);
    try {
      await apiRequest(`/teams/${editing.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: editName,
          short_name: editShort,
          city: editCity || null,
          country: editCountry || null,
          status: editStatus,
          is_provisional: editStatus === 'PENDING_SETUP',
        }),
      });
      setSuccess(`Equipe ${editing.code} atualizada.`);
      setEditing(null);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao atualizar equipe.');
    }
  };

  const handleAssignPresident = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing || !presName.trim()) return;
    setError(null);
    try {
      await apiRequest('/presidents/assign', {
        method: 'POST',
        body: JSON.stringify({
          team_id: editing.id,
          person: { full_name: presName.trim() },
          role_title: presTitle.trim() || 'Presidente',
          term_start: presStart,
        }),
      });
      const res = await apiRequest<{ data: PresidentRecord[] }>(`/teams/${editing.id}/presidents`);
      setPresHistory(res.data);
      setPresName('');
      setSuccess(`Presidência de ${editing.code} atualizada com histórico preservado.`);
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao nomear presidente.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Equipes Oficiais e Presidentes</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            48 equipes iniciais editáveis com suporte a sucessão presidencial preservando histórico de mandatos.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
        >
          Cadastrar equipe
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, código ou cidade..."
            className="w-full pl-9 pr-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#1D4ED8]"
          />
        </div>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-md focus:outline-none focus:border-[#1D4ED8]"
        >
          <option value="">Todos os status</option>
          {Object.entries(TEAM_STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <span className="text-xs text-slate-500 font-mono tabular-nums ml-auto">{teams.length} equipes</span>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <div className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <table className="w-full text-sm min-w-[780px]">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-left text-xs font-medium text-slate-500">
              <th className="py-2.5 px-4">Código</th>
              <th className="py-2.5 px-4">Sigla</th>
              <th className="py-2.5 px-4">Nome da equipe</th>
              <th className="py-2.5 px-4">Localidade</th>
              <th className="py-2.5 px-4">Presidente atual</th>
              <th className="py-2.5 px-4">Status</th>
              <th className="py-2.5 px-4 text-right">Ação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              Array.from({ length: 8 }).map((_, i) => (
                <tr key={i}>
                  <td colSpan={7} className="py-3 px-4">
                    <div className="h-5 bg-slate-100 rounded animate-pulse" />
                  </td>
                </tr>
              ))
            ) : (
              teams.map((team) => (
                <tr key={team.id} className="hover:bg-slate-50 transition-colors">
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">{team.code}</td>
                  <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{team.short_name}</td>
                  <td className="py-2.5 px-4 font-medium text-slate-900">{team.name}</td>
                  <td className="py-2.5 px-4 text-xs text-slate-600">
                    {team.city || team.country ? [team.city, team.country].filter(Boolean).join(', ') : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-xs text-slate-700">{team.president_name ?? 'Não designado'}</td>
                  <td className={`py-2.5 px-4 text-xs font-medium whitespace-nowrap ${statusTextColor(team.status)}`}>
                    {labelFor(TEAM_STATUS_LABELS, team.status)}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => openEdit(team)}
                      className="text-xs font-medium text-[#1D4ED8] hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Gerenciar
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Create Team Modal */}
      <Modal open={creating} title="Cadastrar nova equipe" onClose={() => setCreating(false)}>
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Código único</span>
              <input
                type="text"
                required
                placeholder="KL-49"
                value={newCode}
                onChange={(e) => setNewCode(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Sigla</span>
              <input
                type="text"
                required
                placeholder="EQ49"
                value={newShort}
                onChange={(e) => setNewShort(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Nome oficial</span>
            <input
              type="text"
              required
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Cidade</span>
              <input
                type="text"
                value={newCity}
                onChange={(e) => setNewCity(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">País</span>
              <input
                type="text"
                value={newCountry}
                onChange={(e) => setNewCountry(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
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
              Salvar equipe
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Team & President Modal */}
      <Modal
        open={Boolean(editing)}
        title={editing ? `Gerenciar ${editing.code}` : ''}
        subtitle="Atualize dados institucionais e controle mandatos presidenciais com histórico."
        onClose={() => setEditing(null)}
        wide
      >
        <form onSubmit={handleUpdate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Nome oficial</span>
              <input
                type="text"
                required
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Sigla</span>
              <input
                type="text"
                required
                value={editShort}
                onChange={(e) => setEditShort(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Cidade</span>
              <input
                type="text"
                value={editCity}
                onChange={(e) => setEditCity(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">País</span>
              <input
                type="text"
                value={editCountry}
                onChange={(e) => setEditCountry(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Status</span>
              <select
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                {Object.entries(TEAM_STATUS_LABELS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Salvar dados da equipe
            </button>
          </div>
        </form>

        <div className="mt-8 pt-6 border-t border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">Presidência da equipe</h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Ao nomear um novo presidente, o mandato anterior é encerrado automaticamente e preservado no histórico.
          </p>

          {presHistory.length > 0 ? (
            <table className="w-full text-xs mt-3 border border-slate-200 rounded-md overflow-hidden">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 px-3 text-left">Nome</th>
                  <th className="py-2 px-3 text-left">Cargo</th>
                  <th className="py-2 px-3 text-left">Mandato</th>
                  <th className="py-2 px-3 text-right">Situação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {presHistory.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2 px-3 font-medium text-slate-900">{p.full_name}</td>
                    <td className="py-2 px-3 text-slate-600">{p.role_title}</td>
                    <td className="py-2 px-3 font-mono text-slate-600">
                      {p.term_start} — {p.term_end ?? 'atual'}
                    </td>
                    <td className={`py-2 px-3 text-right font-medium ${p.is_current ? 'text-[#15803D]' : 'text-slate-500'}`}>
                      {p.is_current ? 'Atual' : 'Encerrado'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : (
            <p className="text-xs text-slate-500 mt-3">Nenhum presidente designado para esta equipe.</p>
          )}

          <form onSubmit={handleAssignPresident} className="mt-4 grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              required
              placeholder="Nome completo"
              value={presName}
              onChange={(e) => setPresName(e.target.value)}
              className="sm:col-span-2 px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <input
              type="date"
              value={presStart}
              onChange={(e) => setPresStart(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-3 py-2 text-xs font-medium text-white bg-[#0F2942] rounded-md cursor-pointer"
            >
              Nomear presidente
            </button>
          </form>
        </div>
      </Modal>
    </div>
  );
}
