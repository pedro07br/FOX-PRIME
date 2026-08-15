import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { formatMoeda } from '../lib/format';
import { IconDownload } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import type { Carteira, ClienteRelatorioCarteira, RelatorioCarteira as RelatorioCarteiraTipo } from '../types';

function Secao({
  titulo,
  descricao,
  cor,
  total,
  clientes,
  campoDireita,
}: {
  titulo: string;
  descricao: string;
  cor: 'red' | 'amber' | 'emerald';
  total: number;
  clientes: ClienteRelatorioCarteira[];
  campoDireita?: (c: ClienteRelatorioCarteira) => string;
}) {
  const cores: Record<string, { badge: string; texto: string }> = {
    red: { badge: 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300', texto: 'text-red-600 dark:text-red-400' },
    amber: { badge: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300', texto: 'text-amber-600 dark:text-amber-400' },
    emerald: { badge: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300', texto: 'text-emerald-600 dark:text-emerald-400' },
  };
  const c = cores[cor];

  return (
    <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
      <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-5 py-4">
        <div>
          <h2 className="text-sm font-semibold text-gray-800 dark:text-gray-200">{titulo}</h2>
          <p className="text-xs text-gray-500 dark:text-gray-400">{descricao}</p>
        </div>
        <span className={`inline-flex items-center rounded-full px-3 py-1 text-sm font-semibold ${c.badge}`}>
          {total}
        </span>
      </div>
      {clientes.length === 0 ? (
        <p className="px-5 py-6 text-center text-sm text-gray-400 dark:text-gray-500">Ninguém nessa lista agora.</p>
      ) : (
        <ul className="max-h-96 divide-y divide-gray-100 dark:divide-gray-800 overflow-y-auto">
          {clientes.map((cliente) => (
            <li key={`${cliente.id}-${cliente.parcelaId ?? ''}`} className="flex items-center justify-between px-5 py-3">
              <div className="min-w-0">
                <Link to={`/clientes/${cliente.id}`} className="truncate text-sm font-medium text-brand-600 dark:text-brand-200 hover:underline">
                  {cliente.nome}
                </Link>
                <p className="truncate text-xs text-gray-500 dark:text-gray-400">{cliente.telefone || 'Sem telefone cadastrado'}</p>
              </div>
              {campoDireita && (
                <p className={`flex-shrink-0 text-sm font-medium ${c.texto}`}>{campoDireita(cliente)}</p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function RelatorioCarteiraPage() {
  const { usuario } = useAuth();
  // ADMIN e LIBERACAO enxergam todas as carteiras — o seletor pra escolher
  // uma específica faz sentido pros dois; OPERADOR já vê só a própria.
  const podeVerCarteiras = usuario?.role !== 'OPERADOR';
  const [relatorio, setRelatorio] = useState<RelatorioCarteiraTipo | null>(null);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [carteiraFiltro, setCarteiraFiltro] = useState('');
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar(carteiraId = carteiraFiltro) {
    setCarregando(true);
    setErro(null);
    try {
      const params = carteiraId ? `?carteiraId=${carteiraId}` : '';
      const dados = await api.get<RelatorioCarteiraTipo>(`/dashboard/relatorio-carteira${params}`);
      setRelatorio(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar o relatório.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar('');
    if (podeVerCarteiras) {
      api
        .get<Carteira[]>('/carteiras?ativas=true')
        .then(setCarteiras)
        .catch(() => {
          // silencioso: sem a lista o filtro só some, o relatório geral continua
        });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleFiltroChange(valor: string) {
    setCarteiraFiltro(valor);
    carregar(valor);
  }

  async function handleBaixar(formato: 'pdf' | 'xlsx') {
    const params = carteiraFiltro ? `&carteiraId=${carteiraFiltro}` : '';
    try {
      await api.download(
        `/dashboard/relatorio-carteira/exportar?formato=${formato}${params}`,
        `relatorio-carteira.${formato}`,
      );
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível baixar o relatório.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Relatório da carteira"
        subtitle="Quem não pagou, quem vence hoje e quem está em dia"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {podeVerCarteiras && (
              <select
                value={carteiraFiltro}
                onChange={(e) => handleFiltroChange(e.target.value)}
                className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
              >
                <option value="">Todas as carteiras</option>
                {carteiras.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            )}
            <button
              onClick={() => handleBaixar('pdf')}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              <IconDownload className="h-4 w-4" />
              PDF
            </button>
            <button
              onClick={() => handleBaixar('xlsx')}
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              <IconDownload className="h-4 w-4" />
              Excel
            </button>
          </div>
        }
      />

      {carregando ? (
        <p className="text-sm text-gray-400 dark:text-gray-500">Carregando...</p>
      ) : erro ? (
        <p className="text-sm text-red-600 dark:text-red-400">{erro}</p>
      ) : relatorio ? (
        <div className="grid gap-5 lg:grid-cols-3">
          <Secao
            titulo="Não pagou"
            descricao="Parcelas já vencidas, ainda em aberto"
            cor="red"
            total={relatorio.naoPagou.total}
            clientes={relatorio.naoPagou.clientes}
            campoDireita={(c) => `${c.diasAtraso ?? 0}d · ${formatMoeda(c.valorDevido)}`}
          />
          <Secao
            titulo="Vence hoje"
            descricao="Precisa pagar até o final do dia"
            cor="amber"
            total={relatorio.venceHoje.total}
            clientes={relatorio.venceHoje.clientes}
            campoDireita={(c) => formatMoeda(c.valorDevido)}
          />
          <Secao
            titulo="Em dia"
            descricao="Sem nenhuma parcela em atraso"
            cor="emerald"
            total={relatorio.emDia.total}
            clientes={relatorio.emDia.clientes}
          />
        </div>
      ) : null}
    </div>
  );
}
