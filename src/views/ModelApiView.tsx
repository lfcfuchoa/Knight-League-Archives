import { useEffect, useState } from 'react';
import { ErDiagramSvg } from '../components/ErDiagramSvg';
import { apiRequest } from '../lib/api';
import type { DataModelDocs } from '../lib/types';

export function ModelApiView() {
  const [docs, setDocs] = useState<DataModelDocs | null>(null);
  const [selectedEndpoint, setSelectedEndpoint] = useState('/api/v1/health');
  const [responseText, setResponseText] = useState<string>('');
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    apiRequest<DataModelDocs>('/docs')
      .then((res) => setDocs(res))
      .catch(() => setDocs(null));
  }, []);

  const runGet = async (path: string) => {
    setSelectedEndpoint(path);
    setRunning(true);
    setResponseStatus(null);
    try {
      const res = await fetch(path);
      setResponseStatus(res.status);
      const data = await res.json();
      setResponseText(JSON.stringify(data, null, 2));
    } catch (err) {
      setResponseText(err instanceof Error ? err.message : 'Erro ao executar requisição.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-lg font-semibold text-slate-900">Modelo de Dados e API Modular</h1>
        <p className="text-xs text-slate-500 mt-0.5">
          {docs?.summary ?? 'Documentação estrutural das tabelas, restrições e endpoints REST em /api/v1.'}
        </p>
      </div>

      <ErDiagramSvg />

      {/* Live GET explorer */}
      <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900">Consulta rápida da API</h2>
          {responseStatus !== null && (
            <span className="font-mono text-xs text-slate-600 tabular-nums">HTTP {responseStatus}</span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {[
            '/api/v1/health',
            '/api/v1/modalities',
            '/api/v1/teams',
            '/api/v1/draft/2027',
            '/api/v1/competitions',
            '/api/v1/rules',
            '/api/v1/game-isolation/records',
          ].map((ep) => (
            <button
              key={ep}
              type="button"
              onClick={() => runGet(ep)}
              className={`px-3 py-1.5 text-xs font-mono rounded-md border transition-colors cursor-pointer whitespace-nowrap ${
                selectedEndpoint === ep
                  ? 'bg-[#0F2942] text-white border-[#0F2942]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              GET {ep}
            </button>
          ))}
        </div>
        <pre className="bg-slate-950 text-slate-100 text-xs font-mono p-4 rounded-md overflow-x-auto max-h-72 leading-relaxed">
          {running
            ? 'Executando consulta...'
            : responseText || 'Clique em um dos endpoints acima para inspecionar a resposta JSON real.'}
        </pre>
      </section>

      {docs && (
        <>
          <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Tabelas do banco ({docs.tables.length})</h2>
            </div>
            <table className="w-full text-xs min-w-[780px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-left font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4">Tabela</th>
                  <th className="py-2.5 px-4">Módulo</th>
                  <th className="py-2.5 px-4">Descrição</th>
                  <th className="py-2.5 px-4">Colunas-chave</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {docs.tables.map((t) => (
                  <tr key={t.name}>
                    <td className="py-2.5 px-4 font-mono font-medium text-[#0F2942]">{t.name}</td>
                    <td className="py-2.5 px-4 text-slate-600 whitespace-nowrap">{t.module}</td>
                    <td className="py-2.5 px-4 text-slate-700">{t.description}</td>
                    <td className="py-2.5 px-4 font-mono text-slate-500">{t.keyColumns.join(', ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section className="bg-white border border-slate-200 rounded-lg overflow-x-auto">
            <div className="px-5 py-3.5 border-b border-slate-200">
              <h2 className="text-sm font-semibold text-slate-900">Catálogo de endpoints ({docs.endpoints.length})</h2>
            </div>
            <table className="w-full text-xs min-w-[700px]">
              <thead className="bg-slate-50 border-b border-slate-200 text-left font-medium text-slate-500">
                <tr>
                  <th className="py-2.5 px-4 w-20">Método</th>
                  <th className="py-2.5 px-4">Rota</th>
                  <th className="py-2.5 px-4">Módulo</th>
                  <th className="py-2.5 px-4">Função</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {docs.endpoints.map((ep) => (
                  <tr key={`${ep.method}-${ep.path}`}>
                    <td className="py-2.5 px-4 font-mono font-semibold text-slate-800">{ep.method}</td>
                    <td className="py-2.5 px-4 font-mono text-[#1D4ED8]">{ep.path}</td>
                    <td className="py-2.5 px-4 text-slate-600">{ep.module}</td>
                    <td className="py-2.5 px-4 text-slate-700">{ep.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </div>
  );
}
