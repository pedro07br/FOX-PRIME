import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatData, formatMoeda } from '../lib/format';
import { PageHeader } from '../components/PageHeader';
import type { Emprestimo } from '../types';

function diasDesde(data: string): number {
  const ms = Date.now() - new Date(data).getTime();
  return Math.max(0, Math.floor(ms / (1000 * 60 * 60 * 24)));
}

export default function Liberacao() {
  const [emprestimos, setEmprestimos] = useState<Emprestimo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Emprestimo[]>('/emprestimos?status=EM_ANALISE')
      .then(setEmprestimos)
      .catch((err) => {
        setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar os empréstimos pendentes.');
      })
      .finally(() => setCarregando(false));
  }, []);

  const totalPendente = emprestimos.reduce((soma, e) => soma + Number(e.valorLiberado), 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Liberação"
        subtitle="Empréstimos pendentes — aguardando o anexo do comprovante de pagamento pra serem ativados"
      />

      <p className="text-sm text-gray-500 dark:text-gray-400">
        Se a liberação acontecer depois do 1º vencimento, as datas das parcelas são adiadas automaticamente pelos
        dias de atraso, pra o cliente não começar com parcela vencida.
      </p>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Pendentes de liberação</p>
          <p className="text-2xl font-semibold text-amber-600 dark:text-amber-400">{emprestimos.length}</p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Valor total pendente</p>
          <p className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{formatMoeda(totalPendente)}</p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Nº</th>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Pacote</th>
              <th className="px-4 py-3">Valor</th>
              <th className="px-4 py-3">Contratado em</th>
              <th className="px-4 py-3">Cadastrado por</th>
              <th className="px-4 py-3">Aguardando há</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-red-600 dark:text-red-400">{erro}</td>
              </tr>
            ) : emprestimos.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Nenhum empréstimo pendente de liberação — tudo em dia.
                </td>
              </tr>
            ) : (
              emprestimos.map((emp) => {
                const dias = diasDesde(emp.createdAt);
                return (
                  <tr key={emp.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td className="px-4 py-3">
                      <Link to={`/emprestimos/${emp.id}`} className="font-medium text-brand-600 dark:text-brand-200 hover:underline">
                        #{emp.numero}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-gray-700 dark:text-gray-300">{emp.cliente?.nomeCompleto}</td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {typeof emp.pacote === 'object' && emp.pacote && 'nome' in emp.pacote ? emp.pacote.nome : '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatMoeda(emp.valorLiberado)}</td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatData(emp.dataContratacao)}</td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{emp.criadoPor?.nome ?? '—'}</td>
                    <td className={`px-4 py-3 font-medium ${dias >= 2 ? 'text-red-600 dark:text-red-400' : 'text-amber-600 dark:text-amber-400'}`}>
                      {dias === 0 ? 'Hoje' : `${dias} dia(s)`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Link to={`/emprestimos/${emp.id}`} className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline">
                        Anexar comprovante
                      </Link>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
