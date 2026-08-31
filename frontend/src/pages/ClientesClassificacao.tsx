import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { Tabs } from '../components/Tabs';
import { ClassificacaoBadge } from '../components/StatusBadge';
import { IconRefresh } from '../components/icons';
import { classificacaoClienteLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import type { Cliente, ClassificacaoCliente } from '../types';

const FILTROS: { id: ClassificacaoCliente | ''; label: string }[] = [
  { id: '', label: 'Todos' },
  { id: 'BOM', label: 'Bons clientes' },
  { id: 'RUIM', label: 'Clientes ruins' },
  { id: 'NEUTRO', label: 'Neutros' },
];

export default function ClientesClassificacao() {
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';

  const [filtro, setFiltro] = useState<ClassificacaoCliente | ''>('');
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [contagens, setContagens] = useState<Record<'BOM' | 'RUIM' | 'NEUTRO', number>>({
    BOM: 0,
    RUIM: 0,
    NEUTRO: 0,
  });
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [recalculando, setRecalculando] = useState(false);

  async function carregarLista() {
    setCarregando(true);
    setErro(null);
    try {
      const params = new URLSearchParams({ tamanhoPagina: '100' });
      if (filtro) params.set('classificacao', filtro);
      const resposta = await api.get<{ dados: Cliente[] }>(`/clientes?${params.toString()}`);
      setClientes(resposta.dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar os clientes.');
    } finally {
      setCarregando(false);
    }
  }

  async function carregarContagens() {
    try {
      const [bom, ruim, neutro] = await Promise.all([
        api.get<{ total: number }>('/clientes?classificacao=BOM&tamanhoPagina=1'),
        api.get<{ total: number }>('/clientes?classificacao=RUIM&tamanhoPagina=1'),
        api.get<{ total: number }>('/clientes?classificacao=NEUTRO&tamanhoPagina=1'),
      ]);
      setContagens({ BOM: bom.total, RUIM: ruim.total, NEUTRO: neutro.total });
    } catch {
      // resumo é só um complemento visual — não bloqueia a tela por falha aqui
    }
  }

  useEffect(() => {
    carregarContagens();
  }, []);

  useEffect(() => {
    carregarLista();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filtro]);

  async function handleClassificacaoManual(clienteId: string, valor: string) {
    setSalvandoId(clienteId);
    try {
      await api.patch(`/clientes/${clienteId}/classificacao`, {
        classificacaoManual: valor === '' ? null : (valor as ClassificacaoCliente),
      });
      await Promise.all([carregarLista(), carregarContagens()]);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível atualizar a classificação.');
    } finally {
      setSalvandoId(null);
    }
  }

  async function handleRecalcularTudo() {
    setRecalculando(true);
    try {
      await api.post('/clientes/recalcular-classificacoes');
      await Promise.all([carregarLista(), carregarContagens()]);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível recalcular as classificações.');
    } finally {
      setRecalculando(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes bons e ruins"
        subtitle="Classificação de relacionamento — recompense quem paga em dia, sinalize quem não deve mais operar com a empresa"
        actions={
          isAdmin && (
            <button
              type="button"
              onClick={handleRecalcularTudo}
              disabled={recalculando}
              title="A classificação é atualizada automaticamente a cada pagamento, atraso ou mudança de status — use isto só se algo parecer desatualizado."
              className="flex items-center gap-1.5 rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800 disabled:opacity-60"
            >
              <IconRefresh className={`h-4 w-4 ${recalculando ? 'animate-spin' : ''}`} />
              {recalculando ? 'Recalculando...' : 'Recalcular agora'}
            </button>
          )
        }
      />

      <div className="grid grid-cols-3 gap-4">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Bons clientes</p>
          <p className="mt-1 text-2xl font-semibold text-emerald-600 dark:text-emerald-400">{contagens.BOM}</p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Clientes ruins</p>
          <p className="mt-1 text-2xl font-semibold text-red-600 dark:text-red-400">{contagens.RUIM}</p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Neutros (sem histórico suficiente)</p>
          <p className="mt-1 text-2xl font-semibold text-gray-600 dark:text-gray-400">{contagens.NEUTRO}</p>
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <Tabs tabs={FILTROS.map((f) => ({ id: f.id || 'TODOS', label: f.label }))} ativa={filtro || 'TODOS'} onChange={(id) => setFiltro(id === 'TODOS' ? '' : (id as ClassificacaoCliente))} />

        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">CPF</th>
              <th className="px-4 py-3">Classificação</th>
              {isAdmin && <th className="px-4 py-3">Ajuste manual</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-red-600 dark:text-red-400">{erro}</td>
              </tr>
            ) : clientes.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Nenhum cliente encontrado nesse filtro.</td>
              </tr>
            ) : (
              clientes.map((cliente) => (
                <tr key={cliente.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400">#{cliente.codigo}</td>
                  <td className="px-4 py-3">
                    <Link to={`/clientes/${cliente.id}`} className="font-medium text-brand-600 dark:text-brand-200 hover:underline">
                      {cliente.nomeCompleto}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.cpf}</td>
                  <td className="px-4 py-3">
                    {cliente.classificacao && (
                      <ClassificacaoBadge
                        classificacao={cliente.classificacao}
                        label={classificacaoClienteLabel[cliente.classificacao]}
                      />
                    )}
                    {cliente.classificacaoManual && (
                      <span className="ml-1.5 text-xs text-gray-400 dark:text-gray-500">(manual)</span>
                    )}
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3">
                      <select
                        disabled={salvandoId === cliente.id}
                        value={cliente.classificacaoManual ?? ''}
                        onChange={(e) => handleClassificacaoManual(cliente.id, e.target.value)}
                        className="rounded-lg border border-gray-300 dark:border-gray-700 px-2 py-1 text-xs disabled:opacity-60"
                      >
                        <option value="">Automática</option>
                        <option value="BOM">Forçar: Bom</option>
                        <option value="RUIM">Forçar: Ruim</option>
                        <option value="NEUTRO">Forçar: Neutro</option>
                      </select>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
