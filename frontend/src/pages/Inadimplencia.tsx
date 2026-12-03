import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatData, formatMoeda } from '../lib/format';
import { PageHeader } from '../components/PageHeader';
import { CadastroAlteradoBadge } from '../components/CadastroAlteradoBadge';
import type { Parcela } from '../types';

export default function Inadimplencia() {
  const [parcelas, setParcelas] = useState<Parcela[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    api
      .get<Parcela[]>('/parcelas/atrasadas')
      .then(setParcelas)
      .catch((err) => {
        setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar as parcelas em atraso.');
      })
      .finally(() => setCarregando(false));
  }, []);

  const totalAtrasado = parcelas.reduce(
    (soma, p) => soma + (Number(p.valorAtualizado) - Number(p.valorPago)),
    0,
  );

  return (
    <div className="space-y-6">
      <PageHeader title="Inadimplência" subtitle="Parcelas em atraso e valores a acompanhar" />

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
        <p className="text-xs text-gray-500 dark:text-gray-400">Total em atraso</p>
        <p className="text-2xl font-semibold text-red-600 dark:text-red-400">{formatMoeda(totalAtrasado)}</p>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Empréstimo</th>
              <th className="px-4 py-3">Parcela</th>
              <th className="px-4 py-3">Vencimento</th>
              <th className="px-4 py-3">Dias em atraso</th>
              <th className="px-4 py-3">Saldo devedor</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-red-600 dark:text-red-400">{erro}</td>
              </tr>
            ) : parcelas.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Nenhuma parcela em atraso no momento.
                </td>
              </tr>
            ) : (
              parcelas.map((parcela) => (
                <tr key={parcela.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3">
                    <Link
                      to={`/clientes/${parcela.emprestimo?.cliente?.id}`}
                      className="font-medium text-brand-600 dark:text-brand-200 hover:underline"
                    >
                      {parcela.emprestimo?.cliente?.nomeCompleto}
                    </Link>
                    <CadastroAlteradoBadge data={parcela.emprestimo?.cliente?.dadosAlteradosEm} />
                  </td>
                  <td className="px-4 py-3">
                    <Link to={`/emprestimos/${parcela.emprestimoId}`} className="text-brand-600 dark:text-brand-200 hover:underline">
                      #{parcela.emprestimo?.numero}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{parcela.numero}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatData(parcela.dataVencimento)}</td>
                  <td className="px-4 py-3 font-medium text-red-600 dark:text-red-400">{parcela.diasAtraso} dia(s)</td>
                  <td className="px-4 py-3 text-gray-900 dark:text-gray-100">{formatMoeda(Number(parcela.valorAtualizado) - Number(parcela.valorPago))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
