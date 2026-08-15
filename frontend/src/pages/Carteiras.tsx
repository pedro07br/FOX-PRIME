import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { IconBuilding, IconPlus, IconX } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import type { Carteira } from '../types';

const CARTEIRA_VAZIA = { nome: '', descricao: '' };

function ModalCarteira({
  carteiraAlvo,
  onFechar,
  onSalvo,
}: {
  carteiraAlvo: Carteira | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const editando = Boolean(carteiraAlvo);
  const [form, setForm] = useState(
    carteiraAlvo ? { nome: carteiraAlvo.nome, descricao: carteiraAlvo.descricao ?? '' } : CARTEIRA_VAZIA,
  );
  const [ativo, setAtivo] = useState(carteiraAlvo?.ativo ?? true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvando(true);
    try {
      if (carteiraAlvo) {
        await api.put(`/carteiras/${carteiraAlvo.id}`, { ...form, ativo });
      } else {
        await api.post('/carteiras', form);
      }
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar a carteira.');
    } finally {
      setSalvando(false);
    }
  }

  const campo =
    'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-md flex-col rounded-xl bg-white dark:bg-gray-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{editando ? 'Editar carteira' : 'Nova carteira'}</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600 dark:hover:text-gray-400">
            <IconX className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label className={rotulo}>Nome da carteira</label>
              <input
                required
                value={form.nome}
                onChange={(e) => set('nome', e.target.value)}
                className={campo}
                placeholder="Ex: Carteira Centro"
              />
            </div>
            <div>
              <label className={rotulo}>Descrição (opcional)</label>
              <textarea
                rows={3}
                value={form.descricao}
                onChange={(e) => set('descricao', e.target.value)}
                className={campo}
              />
            </div>
            {editando && (
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                Carteira ativa (desmarcar tira ela das opções de atribuição — clientes e usuários já vinculados
                continuam)
              </label>
            )}
          </div>

          <div className="border-t border-gray-100 dark:border-gray-800 px-6 py-4">
            {erro && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onFechar} className="rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {salvando ? 'Salvando...' : 'Salvar carteira'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Carteiras() {
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [carteiraEditando, setCarteiraEditando] = useState<Carteira | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Carteira[]>('/carteiras');
      setCarteiras(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar as carteiras.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (isAdmin) carregar();
    else setCarregando(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleExcluir(alvo: Carteira) {
    if (!confirm(`Excluir a carteira "${alvo.nome}"?`)) return;
    try {
      const resultado = await api.delete<{ mensagem?: string } | undefined>(`/carteiras/${alvo.id}`);
      if (resultado?.mensagem) alert(resultado.mensagem);
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível excluir a carteira.');
    }
  }

  // A API já bloqueia (403) quem não é ADMIN — essa tela nem tenta chamar a
  // API nesse caso, pra não mostrar uma lista quebrada / erro confuso. Um
  // OPERADOR não precisa dessa tela: ele já opera dentro da própria carteira
  // sem precisar ver as outras.
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Carteiras" subtitle="Gestão das carteiras de clientes" />
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-16 text-center shadow-sm">
          <IconBuilding className="h-8 w-8 text-gray-300 dark:text-gray-700" />
          <p className="mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">Acesso restrito</p>
          <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
            Somente administradores podem gerenciar as carteiras do sistema.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Carteiras"
        subtitle="Cada carteira agrupa um conjunto de clientes e operadores"
        actions={
          <button
            onClick={() => {
              setCarteiraEditando(null);
              setModalAberto(true);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <IconPlus className="h-4 w-4" />
            Nova carteira
          </button>
        }
      />

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3">Clientes</th>
              <th className="px-4 py-3">Operadores</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3"></th>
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
            ) : carteiras.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Nenhuma carteira cadastrada.</td>
              </tr>
            ) : (
              carteiras.map((c) => (
                <tr key={c.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3 font-medium text-gray-900 dark:text-gray-100">{c.nome}</td>
                  <td className="max-w-xs truncate px-4 py-3 text-gray-600 dark:text-gray-400">{c.descricao || '-'}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{c._count?.clientes ?? 0}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{c._count?.usuarios ?? 0}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        c.ativo ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                      }`}
                    >
                      {c.ativo ? 'Ativa' : 'Inativa'}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex justify-end gap-3">
                      <button
                        onClick={() => {
                          setCarteiraEditando(c);
                          setModalAberto(true);
                        }}
                        className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                      >
                        Editar
                      </button>
                      <button
                        onClick={() => handleExcluir(c)}
                        className="text-xs font-medium text-gray-500 dark:text-gray-400 hover:underline"
                      >
                        Excluir
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalAberto && (
        <ModalCarteira
          carteiraAlvo={carteiraEditando}
          onFechar={() => setModalAberto(false)}
          onSalvo={() => {
            setModalAberto(false);
            carregar();
          }}
        />
      )}
    </div>
  );
}
