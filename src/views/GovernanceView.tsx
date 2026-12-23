import { useCallback, useEffect, useState } from 'react';
import { FeedbackBanner } from '../components/FeedbackBanner';
import { Modal } from '../components/Modal';
import { apiRequest, formatDateTime } from '../lib/api';
import { AUDIT_ACTION_LABELS, labelFor, RULE_STATUS_LABELS, statusTextColor } from '../lib/labels';
import type { AuditLogEntry, Modality, RuleVersion } from '../lib/types';

interface GovernanceViewProps {
  onMutated: () => void;
}

export function GovernanceView({ onMutated }: GovernanceViewProps) {
  const [rules, setRules] = useState<RuleVersion[]>([]);
  const [logs, setLogs] = useState<AuditLogEntry[]>([]);
  const [modalities, setModalities] = useState<Modality[]>([]);
  const [actionFilter, setActionFilter] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [creating, setCreating] = useState(false);
  const [code, setCode] = useState('');
  const [versionTag, setVersionTag] = useState('0.2.0-draft');
  const [title, setTitle] = useState('');
  const [summary, setSummary] = useState('');
  const [modalityId, setModalityId] = useState('');
  const [status, setStatus] = useState('DRAFT');
  const [supersedesId, setSupersedesId] = useState('');

  const load = useCallback(async () => {
    setError(null);
    try {
      const [rRes, lRes, mRes] = await Promise.all([
        apiRequest<{ data: RuleVersion[] }>('/rules'),
        apiRequest<{ data: AuditLogEntry[] }>(
          `/rules/audit-log${actionFilter ? `?action=${encodeURIComponent(actionFilter)}` : ''}`
        ),
        apiRequest<{ data: Modality[] }>('/modalities'),
      ]);
      setRules(rRes.data);
      setLogs(lRes.data);
      setModalities(mRes.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao carregar governança.');
    }
  }, [actionFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/rules', {
        method: 'POST',
        body: JSON.stringify({
          code,
          version_tag: versionTag,
          title,
          summary: summary || null,
          modality_id: modalityId || null,
          status,
          supersedes_version_id: supersedesId || null,
        }),
      });
      setSuccess('Nova versão de regra registrada com rastreabilidade.');
      setCreating(false);
      setCode('');
      setTitle('');
      setSummary('');
      await load();
      onMutated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao criar versão de regra.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-semibold text-slate-900">Versionamento de Regras e Auditoria</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Versões ativas tornam-se imutáveis no banco de dados. Todo o histórico de alterações e bloqueios é preservado.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="px-4 py-2 text-xs font-medium text-white bg-[#0F2942] hover:bg-[#173A5E] rounded-md cursor-pointer whitespace-nowrap"
        >
          Nova versão de regra
        </button>
      </div>

      {error && <FeedbackBanner type="error" message={error} onDismiss={() => setError(null)} />}
      {success && <FeedbackBanner type="success" message={success} onDismiss={() => setSuccess(null)} />}

      <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200">
          <h2 className="text-sm font-semibold text-slate-900">Versões de regulamento ({rules.length})</h2>
        </div>
        <table className="w-full text-sm min-w-[740px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-left text-xs font-medium text-slate-500">
            <tr>
              <th className="py-2.5 px-4">Código</th>
              <th className="py-2.5 px-4">Versão</th>
              <th className="py-2.5 px-4">Título</th>
              <th className="py-2.5 px-4">Escopo</th>
              <th className="py-2.5 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rules.map((r) => (
              <tr key={r.id}>
                <td className="py-2.5 px-4 font-mono text-xs text-slate-700">{r.code}</td>
                <td className="py-2.5 px-4 font-mono text-xs text-slate-600">{r.version_tag}</td>
                <td className="py-2.5 px-4">
                  <div className="font-medium text-slate-900">{r.title}</div>
                  {r.summary && <div className="text-xs text-slate-500 mt-0.5 max-w-xl">{r.summary}</div>}
                </td>
                <td className="py-2.5 px-4 text-xs text-slate-600">{r.modality_name ?? 'Global / Core'}</td>
                <td className={`py-2.5 px-4 text-xs font-medium whitespace-nowrap ${statusTextColor(r.status)}`}>
                  {labelFor(RULE_STATUS_LABELS, r.status)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold text-slate-900">Trilha de auditoria imutável</h2>
          <select
            value={actionFilter}
            onChange={(e) => setActionFilter(e.target.value)}
            className="px-3 py-1.5 text-xs bg-white border border-slate-200 rounded-md"
          >
            <option value="">Todas as ações</option>
            {Object.entries(AUDIT_ACTION_LABELS).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <table className="w-full text-xs min-w-[760px]">
          <thead className="bg-slate-50 border-b border-slate-200 text-left font-medium text-slate-500">
            <tr>
              <th className="py-2.5 px-4">Data / Hora</th>
              <th className="py-2.5 px-4">Ação</th>
              <th className="py-2.5 px-4">Entidade</th>
              <th className="py-2.5 px-4">Origem</th>
              <th className="py-2.5 px-4">Ator</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((log) => (
              <tr key={log.id} className="hover:bg-slate-50">
                <td className="py-2.5 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                  {formatDateTime(log.created_at)}
                </td>
                <td className={`py-2.5 px-4 font-medium whitespace-nowrap ${statusTextColor(log.action)}`}>
                  {labelFor(AUDIT_ACTION_LABELS, log.action)}
                </td>
                <td className="py-2.5 px-4 font-mono text-slate-700">
                  {log.entity_type} · {log.entity_id}
                </td>
                <td className="py-2.5 px-4 text-slate-600">{log.source}</td>
                <td className="py-2.5 px-4 text-slate-600">{log.actor}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <Modal open={creating} title="Nova versão de regulamento" onClose={() => setCreating(false)}>
        <form onSubmit={handleCreateRule} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Código único</span>
              <input
                type="text"
                required
                placeholder="CORE-RULES-0.2.0"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Tag de versão</span>
              <input
                type="text"
                required
                value={versionTag}
                onChange={(e) => setVersionTag(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Título</span>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Modalidade (opcional)</span>
              <select
                value={modalityId}
                onChange={(e) => setModalityId(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="">Global / Core</option>
                {modalities.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.code} — {m.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-slate-700">Status</span>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value)}
                className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
              >
                <option value="PENDING">Pendente</option>
                <option value="DRAFT">Rascunho</option>
                <option value="UNDER_REVIEW">Em revisão</option>
                <option value="ACTIVE">Ativa (trava automaticamente)</option>
              </select>
            </label>
          </div>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Substitui versão anterior (opcional)</span>
            <select
              value={supersedesId}
              onChange={(e) => setSupersedesId(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md bg-white"
            >
              <option value="">Nenhuma</option>
              {rules.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.code} ({r.version_tag})
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="text-xs font-medium text-slate-700">Resumo</span>
            <textarea
              rows={2}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              className="mt-1 w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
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
              Criar versão
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
