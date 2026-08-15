import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api, ApiError } from '../lib/api';
import { formatMoeda } from '../lib/format';
import { PageHeader } from '../components/PageHeader';
import { IconAlertTriangle } from '../components/icons';
import { useTheme } from '../context/ThemeContext';
import type { DashboardResumo, HistoricoMensal, Notificacao } from '../types';

function Card({ titulo, valor, destaque }: { titulo: string; valor: string; destaque?: 'alerta' | 'ok' }) {
  const cor =
    destaque === 'alerta' ? 'text-red-600 dark:text-red-400' : destaque === 'ok' ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-900 dark:text-gray-100';
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
      <p className="text-sm text-gray-500 dark:text-gray-400">{titulo}</p>
      <p className={`mt-1 text-2xl font-semibold ${cor}`}>{valor}</p>
    </div>
  );
}

// Recharts usa props inline (SVG), não classes Tailwind — então grade, eixos,
// tooltip e legenda precisam receber a cor certa na mão conforme o tema atual.
function useCoresGrafico(tema: 'light' | 'dark') {
  const corEixo = tema === 'dark' ? '#9ca3af' : '#6b7280';
  const corGrade = tema === 'dark' ? '#1f2937' : '#e5e7eb';
  const tooltipStyle = {
    backgroundColor: tema === 'dark' ? '#111827' : '#ffffff',
    border: `1px solid ${tema === 'dark' ? '#1f2937' : '#e5e7eb'}`,
    borderRadius: 8,
    color: tema === 'dark' ? '#e5e7eb' : '#111827',
    fontSize: 13,
  };
  return { corEixo, corGrade, tooltipStyle, legendStyle: { fontSize: 13, color: corEixo } };
}

export default function Dashboard() {
  const { tema } = useTheme();
  const { corEixo, corGrade, tooltipStyle, legendStyle } = useCoresGrafico(tema);
  const [resumo, setResumo] = useState<DashboardResumo | null>(null);
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [historico, setHistorico] = useState<HistoricoMensal[]>([]);
  const [periodoMeses, setPeriodoMeses] = useState<6 | 12>(6);
  const [carregando, setCarregando] = useState(true);
  const [carregandoHistorico, setCarregandoHistorico] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      api.get<DashboardResumo>('/dashboard'),
      api.get<Notificacao[]>('/notificacoes?apenasNaoLidas=true'),
    ])
      .then(([resumoData, notifData]) => {
        setResumo(resumoData);
        setNotificacoes(notifData.slice(0, 6));
      })
      .catch((err) => {
        setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar o dashboard.');
      })
      .finally(() => setCarregando(false));
  }, []);

  useEffect(() => {
    setCarregandoHistorico(true);
    api
      .get<HistoricoMensal[]>(`/dashboard/historico?meses=${periodoMeses}`)
      .then(setHistorico)
      .catch(() => {
        // gráfico histórico é complementar — uma falha aqui não deve travar o resto do dashboard
        setHistorico([]);
      })
      .finally(() => setCarregandoHistorico(false));
  }, [periodoMeses]);

  if (carregando) {
    return <p className="text-gray-500 dark:text-gray-400">Carregando dashboard...</p>;
  }

  if (erro || !resumo) {
    return <p className="text-red-600 dark:text-red-400">{erro || 'Não foi possível carregar o dashboard.'}</p>;
  }

  const dadosGrafico = [
    { nome: 'Emprestado', valor: resumo.valorTotalEmprestado },
    { nome: 'Recebido', valor: resumo.valorTotalRecebido },
    { nome: 'Em aberto', valor: resumo.valorTotalEmAberto },
    { nome: 'Atrasado', valor: resumo.valorAtrasado },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Dashboard" subtitle="Resumo geral da operação" />

      {resumo.detalhePagamentosParaVerificar.passaramDoHorario > 0 && (
        <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 p-4">
          <IconAlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <div>
            <p className="font-medium text-amber-900 dark:text-amber-200">
              Pagamentos para verificar: {resumo.detalhePagamentosParaVerificar.passaramDoHorario}
            </p>
            <p className="text-sm text-amber-800 dark:text-amber-300">
              {resumo.detalhePagamentosParaVerificar.passaramDoHorario} pagamento(s) passaram do horário e ainda
              não foram registrados.
            </p>
            <Link to="/notificacoes" className="mt-2 inline-block text-sm font-medium text-amber-900 dark:text-amber-200 underline">
              Ver central de notificações
            </Link>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Card titulo="Clientes cadastrados" valor={String(resumo.totalClientes)} />
        <Card titulo="Empréstimos ativos" valor={String(resumo.emprestimosAtivos)} />
        <Card titulo="Empréstimos quitados" valor={String(resumo.emprestimosQuitados)} />
        <Card titulo="Clientes inadimplentes" valor={String(resumo.clientesInadimplentes)} destaque="alerta" />
        <Card titulo="Valor total emprestado" valor={formatMoeda(resumo.valorTotalEmprestado)} />
        <Card titulo="Valor total recebido" valor={formatMoeda(resumo.valorTotalRecebido)} destaque="ok" />
        <Card titulo="Valor em aberto" valor={formatMoeda(resumo.valorTotalEmAberto)} />
        <Card titulo="Valor atrasado" valor={formatMoeda(resumo.valorAtrasado)} destaque="alerta" />
        <Card titulo="Vencendo nos próx. 7 dias" valor={formatMoeda(resumo.valorVencimentoProximo)} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold text-gray-700 dark:text-gray-300">Visão financeira</h2>
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={dadosGrafico}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={corGrade} />
              <XAxis dataKey="nome" tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} />
              <YAxis tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} tickFormatter={(v) => `R$${Number(v) / 1000}k`} />
              <Tooltip formatter={(v) => formatMoeda(Number(v))} contentStyle={tooltipStyle} labelStyle={{ color: tooltipStyle.color }} />
              <Bar dataKey="valor" fill="#2563eb" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Notificações recentes</h2>
            <Link to="/notificacoes" className="text-xs font-medium text-brand-600 dark:text-brand-200">
              Ver todas
            </Link>
          </div>
          {notificacoes.length === 0 ? (
            <p className="text-sm text-gray-400 dark:text-gray-500">Nenhuma notificação pendente.</p>
          ) : (
            <ul className="space-y-3">
              {notificacoes.map((n) => (
                <li key={n.id}>
                  <Link
                    to={`/emprestimos/${n.emprestimoId}`}
                    className="block rounded-lg border border-gray-100 dark:border-gray-800 p-3 text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
                  >
                    <p className="font-medium text-gray-800 dark:text-gray-200">{n.cliente?.nomeCompleto}</p>
                    <p className="text-xs text-gray-500 dark:text-gray-400">{n.mensagem}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Histórico mensal — emprestado x recebido</h2>
          <div className="flex gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPeriodoMeses(m)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  periodoMeses === m ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {m} meses
              </button>
            ))}
          </div>
        </div>

        {carregandoHistorico ? (
          <p className="py-14 text-center text-sm text-gray-400 dark:text-gray-500">Carregando histórico...</p>
        ) : historico.every((h) => h.totalEmprestado === 0 && h.totalRecebido === 0) ? (
          <p className="py-14 text-center text-sm text-gray-400 dark:text-gray-500">Sem movimentação registrada nesse período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={historico}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={corGrade} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} />
              <YAxis tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} tickFormatter={(v) => `R$${Number(v) / 1000}k`} />
              <Tooltip formatter={(v) => formatMoeda(Number(v))} contentStyle={tooltipStyle} labelStyle={{ color: tooltipStyle.color }} />
              <Legend wrapperStyle={legendStyle} />
              <Line type="monotone" dataKey="totalEmprestado" name="Emprestado" stroke="#8a6614" strokeWidth={2} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="totalRecebido" name="Recebido" stroke="#059669" strokeWidth={2} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Crescimento — novos clientes x novos empréstimos</h2>
          <div className="flex gap-1 rounded-lg bg-gray-100 dark:bg-gray-800 p-1">
            {([6, 12] as const).map((m) => (
              <button
                key={m}
                onClick={() => setPeriodoMeses(m)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition ${
                  periodoMeses === m ? 'bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 shadow-sm' : 'text-gray-500 dark:text-gray-400 hover:text-gray-700 dark:hover:text-gray-300'
                }`}
              >
                {m} meses
              </button>
            ))}
          </div>
        </div>

        {carregandoHistorico ? (
          <p className="py-14 text-center text-sm text-gray-400 dark:text-gray-500">Carregando histórico...</p>
        ) : historico.every((h) => h.novosClientes === 0 && h.novosEmprestimos === 0) ? (
          <p className="py-14 text-center text-sm text-gray-400 dark:text-gray-500">Sem cadastros novos nesse período.</p>
        ) : (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={historico}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={corGrade} />
              <XAxis dataKey="label" tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} />
              <YAxis tick={{ fontSize: 12, fill: corEixo }} stroke={corEixo} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} labelStyle={{ color: tooltipStyle.color }} />
              <Legend wrapperStyle={legendStyle} />
              <Bar dataKey="novosClientes" name="Novos clientes" fill="#8a6614" radius={[4, 4, 0, 0]} />
              <Bar dataKey="novosEmprestimos" name="Novos empréstimos" fill="#2563eb" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
