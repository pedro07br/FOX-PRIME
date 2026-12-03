import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { ClassificacaoBadge } from '../components/StatusBadge';
import { CadastroAlteradoBadge } from '../components/CadastroAlteradoBadge';
import { ClienteFormModal } from '../components/ClienteFormModal';
import { IconPlus } from '../components/icons';
import { classificacaoClienteLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { pode, restritoACarteira } from '../lib/permissoes';
import type { Carteira, Cliente, ClassificacaoCliente } from '../types';

const OPCOES_CLASSIFICACAO: { valor: ClassificacaoCliente | ''; label: string }[] = [
  { valor: '', label: 'Todas as classificações' },
  { valor: 'BOM', label: classificacaoClienteLabel.BOM },
  { valor: 'RUIM', label: classificacaoClienteLabel.RUIM },
  { valor: 'NEUTRO', label: classificacaoClienteLabel.NEUTRO },
];

export default function Clientes() {
  const { usuario } = useAuth();
  const podeCadastrar = pode.cadastrarCliente(usuario?.role);
  // Ver a carteira de cada cliente (coluna + filtro) faz sentido pra quem
  // enxerga mais de uma: ADMIN e LIBERACAO (que precisa saber onde cada
  // cliente está cadastrado pra conferir antes de liberar). OPERADOR e
  // VENDEDOR já enxergam só a própria carteira em toda listagem (escopo no
  // backend), então a coluna seria sempre igual pra eles — sem utilidade.
  const podeVerCarteiras = !restritoACarteira(usuario?.role);
  const colunas = podeVerCarteiras ? 8 : 7;
  const [searchParams, setSearchParams] = useSearchParams();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [busca, setBusca] = useState(searchParams.get('busca') ?? '');
  const [classificacao, setClassificacao] = useState<ClassificacaoCliente | ''>(
    (searchParams.get('classificacao') as ClassificacaoCliente | null) ?? '',
  );
  const [carteiraFiltro, setCarteiraFiltro] = useState(searchParams.get('carteiraId') ?? '');
  const [carregando, setCarregando] = useState(true);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [erroLista, setErroLista] = useState<string | null>(null);

  async function carregar(filtros: { busca?: string; classificacao?: ClassificacaoCliente | ''; carteiraId?: string } = {}) {
    const termoBusca = filtros.busca ?? busca;
    const classificacaoFiltro = filtros.classificacao ?? classificacao;
    const carteiraIdFiltro = filtros.carteiraId ?? carteiraFiltro;

    setCarregando(true);
    setErroLista(null);
    try {
      const params = new URLSearchParams();
      if (termoBusca) params.set('busca', termoBusca);
      if (classificacaoFiltro) params.set('classificacao', classificacaoFiltro);
      if (carteiraIdFiltro) params.set('carteiraId', carteiraIdFiltro);
      const resposta = await api.get<{ dados: Cliente[] }>(`/clientes?${params.toString()}`);
      setClientes(resposta.dados);
    } catch (err) {
      setErroLista(err instanceof ApiError ? err.message : 'Não foi possível carregar os clientes.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar({
      busca: searchParams.get('busca') ?? '',
      classificacao: (searchParams.get('classificacao') as ClassificacaoCliente | null) ?? '',
      carteiraId: searchParams.get('carteiraId') ?? '',
    });
    if (podeVerCarteiras) {
      api.get<Carteira[]>('/carteiras').then(setCarteiras).catch(() => {
        // silencioso: sem a lista, o filtro/seletor de carteira só fica vazio
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleBuscar() {
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (classificacao) params.classificacao = classificacao;
    if (carteiraFiltro) params.carteiraId = carteiraFiltro;
    setSearchParams(params);
    carregar();
  }

  function handleClassificacaoChange(valor: ClassificacaoCliente | '') {
    setClassificacao(valor);
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (valor) params.classificacao = valor;
    if (carteiraFiltro) params.carteiraId = carteiraFiltro;
    setSearchParams(params);
    carregar({ classificacao: valor });
  }

  function handleCarteiraFiltroChange(valor: string) {
    setCarteiraFiltro(valor);
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (classificacao) params.classificacao = classificacao;
    if (valor) params.carteiraId = valor;
    setSearchParams(params);
    carregar({ carteiraId: valor });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        subtitle="Cadastro e consulta de clientes"
        actions={
          podeCadastrar && (
            <button
              onClick={() => setMostrarModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <IconPlus className="h-4 w-4" />
              Novo cliente
            </button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <input
          placeholder="Buscar por nome, CPF ou telefone..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleBuscar()}
          className="w-full max-w-md rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
        />
        <select
          value={classificacao}
          onChange={(e) => handleClassificacaoChange(e.target.value as ClassificacaoCliente | '')}
          className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
        >
          {OPCOES_CLASSIFICACAO.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.label}
            </option>
          ))}
        </select>
        {podeVerCarteiras && (
          <select
            value={carteiraFiltro}
            onChange={(e) => handleCarteiraFiltroChange(e.target.value)}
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
          onClick={handleBuscar}
          className="rounded-lg bg-gray-100 dark:bg-gray-800 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
        >
          Buscar
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">CPF</th>
              <th className="px-4 py-3">Telefone</th>
              <th className="px-4 py-3">Cidade/UF</th>
              {podeVerCarteiras && <th className="px-4 py-3">Carteira</th>}
              <th className="px-4 py-3">Classificação</th>
              <th className="px-4 py-3">Cadastrado por</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={colunas} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Carregando...
                </td>
              </tr>
            ) : erroLista ? (
              <tr>
                <td colSpan={colunas} className="px-4 py-6 text-center text-red-600 dark:text-red-400">
                  {erroLista}
                </td>
              </tr>
            ) : clientes.length === 0 ? (
              <tr>
                <td colSpan={colunas} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Nenhum cliente encontrado.
                </td>
              </tr>
            ) : (
              clientes.map((cliente) => (
                <tr key={cliente.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400">#{cliente.codigo}</td>
                  <td className="px-4 py-3">
                    <Link to={`/clientes/${cliente.id}`} className="font-medium text-brand-600 dark:text-brand-200 hover:underline">
                      {cliente.nomeCompleto}
                    </Link>
                    <CadastroAlteradoBadge data={cliente.dadosAlteradosEm} />
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.cpf}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.telefone || '-'}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                    {[cliente.cidade, cliente.estado].filter(Boolean).join('/') || '-'}
                  </td>
                  {podeVerCarteiras && (
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {cliente.carteira?.nome ?? <span className="text-amber-600 dark:text-amber-400">Sem carteira</span>}
                    </td>
                  )}
                  <td className="px-4 py-3">
                    {cliente.classificacao && (
                      <ClassificacaoBadge
                        classificacao={cliente.classificacao}
                        label={classificacaoClienteLabel[cliente.classificacao]}
                      />
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.criadoPor?.nome ?? '—'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {mostrarModal && (
        <ClienteFormModal
          carteiras={carteiras}
          podeEscolherCarteira={pode.escolherCarteiraNoCadastro(usuario?.role)}
          onFechar={() => setMostrarModal(false)}
          onSalvo={() => {
            setMostrarModal(false);
            carregar();
          }}
        />
      )}
    </div>
  );
}
