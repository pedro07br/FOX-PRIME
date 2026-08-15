import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatData, formatMoeda, statusEmprestimoLabel, tipoContratoLabel } from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { PageHeader } from '../components/PageHeader';
import { IconPlus } from '../components/icons';
import type { Emprestimo, StatusEmprestimo } from '../types';

const FILTROS: { valor: StatusEmprestimo | ''; label: string }[] = [
  { valor: '', label: 'Todos' },
  { valor: 'ATIVO', label: 'Ativos' },
  { valor: 'QUITADO', label: 'Quitados' },
  { valor: 'ATRASADO', label: 'Atrasados' },
  { valor: 'EM_ANALISE', label: 'Pendentes de liberação' },
  { valor: 'CANCELADO', label: 'Cancelados' },
];

export default function Emprestimos() {
  const [emprestimos, setEmprestimos] = useState<Emprestimo[]>([]);
  const [filtro, setFiltro] = useState<StatusEmprestimo | ''>('');
  const [busca, setBusca] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const params = new URLSearchParams();
      if (filtro) params.set('status', filtro);
      if (busca) params.set('busca', busca);
      const dados = await api.get<Emprestimo[]>(`/emprestimos?${params.toString()}`);
      setEmprestimos(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar os empréstimos.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Empréstimos"
        subtitle="Cadastro e acompanhamento das operações"
        actions={
          <Link
            to="/emprestimos/novo"
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <IconPlus className="h-4 w-4" />
            Novo empréstimo
          </Link>
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <input
          placeholder="Buscar por cliente ou CPF..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && carregar()}
          className="w-full max-w-xs rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
        <div className="flex flex-wrap gap-1">
          {FILTROS.map((f) => (
            <button
              key={f.valor}
              onClick={() => setFiltro(f.valor)}
              className={`rounded-full px-3 py-1.5 text-xs font-medium ${
                filtro === f.valor ? 'bg-brand-600 text-white' : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Nº</th>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Contratação</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Valor liberado</th>
              <th className="px-4 py-3">Valor total</th>
              <th className="px-4 py-3">Parcelas</th>
              <th className="px-4 py-3">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {carregando ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-red-600">{erro}</td>
              </tr>
            ) : emprestimos.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400">Nenhum empréstimo encontrado.</td>
              </tr>
            ) : (
              emprestimos.map((emp) => (
                <tr key={emp.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <Link to={`/emprestimos/${emp.id}`} className="font-medium text-brand-600 hover:underline">
                      #{emp.numero}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-700">{emp.cliente?.nomeCompleto}</td>
                  <td className="px-4 py-3 text-gray-600">{formatData(emp.dataContratacao)}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {tipoContratoLabel[emp.tipoContrato] ?? emp.tipoContrato}
                    {emp.pacote && <span className="block text-xs text-gray-400">{emp.pacote.nome}</span>}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{formatMoeda(emp.valorLiberado)}</td>
                  <td className="px-4 py-3 text-gray-600">{formatMoeda(emp.valorTotal)}</td>
                  <td className="px-4 py-3 text-gray-600">{emp.quantidadeParcelas}x</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={emp.status} label={statusEmprestimoLabel[emp.status]} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
