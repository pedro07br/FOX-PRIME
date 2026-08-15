import { useState, type ReactNode } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { ClienteSearchSelect } from '../components/ClienteSearchSelect';
import { IconDownload, IconFileText, IconShield } from '../components/icons';
import { useAuth } from '../context/AuthContext';

const campo =
  'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
const rotulo = 'mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400';

function CardRelatorio({ titulo, descricao, children }: { titulo: string; descricao: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
      <h2 className="text-sm font-semibold text-gray-900 dark:text-gray-100">{titulo}</h2>
      <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">{descricao}</p>
      <div className="mt-4">{children}</div>
    </div>
  );
}

function BotoesExportar({ caminho, desabilitado }: { caminho: string; desabilitado?: boolean }) {
  const [baixando, setBaixando] = useState<'pdf' | 'xlsx' | null>(null);

  async function baixar(formato: 'pdf' | 'xlsx') {
    setBaixando(formato);
    try {
      const separador = caminho.includes('?') ? '&' : '?';
      await api.download(`${caminho}${separador}formato=${formato}`, `relatorio.${formato}`);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível gerar o relatório.');
    } finally {
      setBaixando(null);
    }
  }

  return (
    <div className="flex gap-2">
      <button
        type="button"
        disabled={desabilitado || baixando !== null}
        onClick={() => baixar('pdf')}
        className="flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <IconFileText className="h-3.5 w-3.5" />
        {baixando === 'pdf' ? 'Gerando...' : 'Baixar PDF'}
      </button>
      <button
        type="button"
        disabled={desabilitado || baixando !== null}
        onClick={() => baixar('xlsx')}
        className="flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <IconDownload className="h-3.5 w-3.5" />
        {baixando === 'xlsx' ? 'Gerando...' : 'Baixar Excel'}
      </button>
    </div>
  );
}

function RelatorioEmprestimos() {
  const [status, setStatus] = useState('');
  const [dataInicio, setDataInicio] = useState('');
  const [dataFim, setDataFim] = useState('');

  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (dataInicio) params.set('dataInicio', dataInicio);
  if (dataFim) params.set('dataFim', dataFim);
  const query = params.toString();

  return (
    <CardRelatorio
      titulo="Empréstimos"
      descricao="Lista de empréstimos, com filtro opcional de status e período de contratação."
    >
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label className={rotulo}>Status</label>
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={campo}>
            <option value="">Todos</option>
            <option value="EM_ANALISE">Em análise</option>
            <option value="ATIVO">Ativo</option>
            <option value="QUITADO">Quitado</option>
            <option value="ATRASADO">Atrasado</option>
            <option value="CANCELADO">Cancelado</option>
          </select>
        </div>
        <div>
          <label className={rotulo}>Contratado de</label>
          <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} className={campo} />
        </div>
        <div>
          <label className={rotulo}>Até</label>
          <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} className={campo} />
        </div>
      </div>
      <BotoesExportar caminho={`/relatorios/emprestimos${query ? `?${query}` : ''}`} />
    </CardRelatorio>
  );
}

function RelatorioInadimplencia() {
  return (
    <CardRelatorio
      titulo="Inadimplência"
      descricao="Todas as parcelas atualmente em atraso, com telefone do cliente para contato."
    >
      <BotoesExportar caminho="/relatorios/inadimplencia" />
    </CardRelatorio>
  );
}

function primeiroDiaDoMesISO(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-01`;
}

function hojeISO(): string {
  const hoje = new Date();
  return `${hoje.getFullYear()}-${String(hoje.getMonth() + 1).padStart(2, '0')}-${String(hoje.getDate()).padStart(2, '0')}`;
}

function RelatorioFinanceiro() {
  const [dataInicio, setDataInicio] = useState(primeiroDiaDoMesISO());
  const [dataFim, setDataFim] = useState(hojeISO());

  const params = new URLSearchParams();
  if (dataInicio) params.set('dataInicio', dataInicio);
  if (dataFim) params.set('dataFim', dataFim);

  return (
    <CardRelatorio titulo="Financeiro por período" descricao="Todos os pagamentos recebidos no período selecionado.">
      <div className="mb-4 grid grid-cols-2 gap-3 sm:max-w-xs">
        <div>
          <label className={rotulo}>De</label>
          <input type="date" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} className={campo} />
        </div>
        <div>
          <label className={rotulo}>Até</label>
          <input type="date" value={dataFim} onChange={(e) => setDataFim(e.target.value)} className={campo} />
        </div>
      </div>
      <BotoesExportar caminho={`/relatorios/financeiro?${params.toString()}`} />
    </CardRelatorio>
  );
}

function RelatorioExtratoCliente() {
  const [clienteId, setClienteId] = useState('');

  return (
    <CardRelatorio titulo="Extrato de cliente" descricao="Histórico completo de parcelas de um cliente específico.">
      <div className="mb-4">
        <ClienteSearchSelect value={clienteId} onChange={(id) => setClienteId(id)} />
      </div>
      <BotoesExportar caminho={`/relatorios/extrato-cliente/${clienteId}`} desabilitado={!clienteId} />
    </CardRelatorio>
  );
}

function RelatorioClassificacao() {
  const [classificacao, setClassificacao] = useState('');

  return (
    <CardRelatorio titulo="Clientes por classificação" descricao="Lista de clientes bons, ruins ou neutros.">
      <div className="mb-4 sm:max-w-xs">
        <label className={rotulo}>Classificação</label>
        <select value={classificacao} onChange={(e) => setClassificacao(e.target.value)} className={campo}>
          <option value="">Todas</option>
          <option value="BOM">Bom cliente</option>
          <option value="RUIM">Cliente ruim</option>
          <option value="NEUTRO">Neutro</option>
        </select>
      </div>
      <BotoesExportar caminho={`/relatorios/classificacao${classificacao ? `?classificacao=${classificacao}` : ''}`} />
    </CardRelatorio>
  );
}

export default function Relatorios() {
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';

  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Relatórios" subtitle="Exportação de relatórios em PDF e Excel" />
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-16 text-center shadow-sm">
          <IconShield className="h-8 w-8 text-gray-300 dark:text-gray-700" />
          <p className="mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">Acesso restrito</p>
          <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
            Relatórios reúnem dados sensíveis de vários clientes de uma vez — disponíveis apenas para administradores.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Relatórios" subtitle="Exporte dados do sistema em PDF ou Excel" />

      <div className="space-y-4">
        <RelatorioEmprestimos />
        <RelatorioInadimplencia />
        <RelatorioFinanceiro />
        <RelatorioExtratoCliente />
        <RelatorioClassificacao />
      </div>
    </div>
  );
}
