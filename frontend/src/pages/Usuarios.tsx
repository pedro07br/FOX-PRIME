import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { IconPlus, IconShield, IconX } from '../components/icons';
import { formatData, roleLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import { restritoACarteira } from '../lib/permissoes';
import type { Carteira, Role, Usuario } from '../types';

const USUARIO_VAZIO = {
  nome: '',
  email: '',
  senha: '',
  role: 'OPERADOR' as Role,
};

function ModalUsuario({
  usuarioAlvo,
  carteiras,
  onFechar,
  onSalvo,
}: {
  usuarioAlvo: Usuario | null;
  carteiras: Carteira[];
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const editando = Boolean(usuarioAlvo);
  const [form, setForm] = useState(
    usuarioAlvo
      ? { nome: usuarioAlvo.nome, email: usuarioAlvo.email, senha: '', role: usuarioAlvo.role }
      : USUARIO_VAZIO,
  );
  const [ativo, setAtivo] = useState(usuarioAlvo?.ativo ?? true);
  const [carteiraId, setCarteiraId] = useState(usuarioAlvo?.carteiraId ?? '');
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
      // ADMIN/LIBERACAO não usam carteira (o backend zera de qualquer forma) —
      // só manda o valor escolhido quando o perfil é OPERADOR ou VENDEDOR.
      const carteiraParaEnviar = restritoACarteira(form.role) ? carteiraId || null : null;
      if (restritoACarteira(form.role) && !carteiraParaEnviar) {
        setErro(
          `Todo ${form.role === 'VENDEDOR' ? 'vendedor' : 'operador'} precisa estar ligado a uma carteira. Escolha a carteira dele.`,
        );
        return;
      }
      if (usuarioAlvo) {
        const payload: Record<string, unknown> = {
          nome: form.nome,
          role: form.role,
          ativo,
          carteiraId: carteiraParaEnviar,
        };
        if (form.senha) payload.senha = form.senha;
        await api.put(`/usuarios/${usuarioAlvo.id}`, payload);
      } else {
        await api.post('/usuarios', { ...form, carteiraId: carteiraParaEnviar });
      }
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar o usuário.');
    } finally {
      setSalvando(false);
    }
  }

  const campo =
    'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none disabled:bg-gray-50 dark:disabled:bg-gray-800 disabled:text-gray-400 dark:disabled:text-gray-500';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-md flex-col rounded-xl bg-white dark:bg-gray-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{editando ? 'Editar usuário' : 'Novo usuário'}</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600 dark:hover:text-gray-400">
            <IconX className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label className={rotulo}>Nome completo</label>
              <input required value={form.nome} onChange={(e) => set('nome', e.target.value)} className={campo} />
            </div>
            <div>
              <label className={rotulo}>E-mail</label>
              <input
                required
                type="email"
                disabled={editando}
                value={form.email}
                onChange={(e) => set('email', e.target.value)}
                className={campo}
              />
              {editando && <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">O e-mail não pode ser alterado depois do cadastro.</p>}
            </div>
            <div>
              <label className={rotulo}>{editando ? 'Nova senha' : 'Senha'}</label>
              <input
                type="password"
                required={!editando}
                minLength={8}
                value={form.senha}
                onChange={(e) => set('senha', e.target.value)}
                placeholder={editando ? 'Deixe em branco para manter a senha atual' : undefined}
                className={campo}
              />
              <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">Mínimo de 8 caracteres.</p>
            </div>
            <div>
              <label className={rotulo}>Perfil de acesso</label>
              <select value={form.role} onChange={(e) => set('role', e.target.value as Role)} className={campo}>
                <option value="OPERADOR">Operador</option>
                <option value="ADMIN">Administrador</option>
                <option value="LIBERACAO">Liberação</option>
                <option value="VENDEDOR">Vendedor</option>
              </select>
              <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                Só administradores veem o Dashboard e os Relatórios, gerenciam usuários e pacotes, excluem clientes e
                editam parcelas manualmente. Liberação vê todas as carteiras, cadastra clientes e anexa comprovantes na
                tela de Liberação. Vendedor só cadastra clientes e abre empréstimos, sempre dentro da carteira dele.
              </p>
            </div>
            {restritoACarteira(form.role) && (
              <div>
                <label className={rotulo}>Carteira</label>
                <select
                  required
                  value={carteiraId}
                  onChange={(e) => setCarteiraId(e.target.value)}
                  className={campo}
                >
                  <option value="">Selecione uma carteira</option>
                  {/* Carteira desativada não recebe ninguém novo (a atual continua aparecendo). */}
                  {carteiras.filter((c) => c.ativo || c.id === carteiraId).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
                <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">
                  {form.role === 'VENDEDOR'
                    ? 'Obrigatório. O vendedor só enxerga essa carteira, e todo cliente que ele cadastrar entra nela.'
                    : 'Obrigatório. O operador só enxerga e cadastra clientes dentro dessa carteira.'}
                </p>
              </div>
            )}
            {editando && (
              <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
                <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                Usuário ativo (desmarcar revoga o acesso imediatamente)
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
                {salvando ? 'Salvando...' : 'Salvar usuário'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Usuarios() {
  const { usuario: usuarioLogado } = useAuth();
  const isAdmin = usuarioLogado?.role === 'ADMIN';
  const [usuarios, setUsuarios] = useState<Usuario[]>([]);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [usuarioEditando, setUsuarioEditando] = useState<Usuario | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Usuario[]>('/usuarios');
      setUsuarios(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar os usuários.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    if (isAdmin) {
      carregar();
      api.get<Carteira[]>('/carteiras').then(setCarteiras).catch(() => {
        // silencioso: sem a lista, o seletor de carteira só fica vazio
      });
    } else {
      setCarregando(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleToggleAtivo(alvo: Usuario) {
    const ativoAtual = alvo.ativo ?? true;
    const acao = ativoAtual ? 'desativar' : 'reativar';
    if (!confirm(`Deseja ${acao} o usuário "${alvo.nome}"?`)) return;
    try {
      await api.put(`/usuarios/${alvo.id}`, { ativo: !ativoAtual });
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : `Não foi possível ${acao} o usuário.`);
    }
  }

  // A API já bloqueia (403) quem não é ADMIN — essa tela nem tenta chamar a
  // API nesse caso, pra não mostrar uma lista quebrada / erro confuso.
  if (!isAdmin) {
    return (
      <div className="space-y-6">
        <PageHeader title="Usuários" subtitle="Gerenciamento de usuários do sistema" />
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6 py-16 text-center shadow-sm">
          <IconShield className="h-8 w-8 text-gray-300 dark:text-gray-700" />
          <p className="mt-3 text-sm font-medium text-gray-700 dark:text-gray-300">Acesso restrito</p>
          <p className="mt-1 max-w-sm text-sm text-gray-500 dark:text-gray-400">
            Somente administradores podem gerenciar os usuários do sistema.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Usuários"
        subtitle="Gerencie quem tem acesso ao sistema e com qual perfil"
        actions={
          <button
            onClick={() => {
              setUsuarioEditando(null);
              setModalAberto(true);
            }}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <IconPlus className="h-4 w-4" />
            Novo usuário
          </button>
        }
      />

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Perfil</th>
              <th className="px-4 py-3">Carteira</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Criado em</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-red-600 dark:text-red-400">{erro}</td>
              </tr>
            ) : usuarios.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Nenhum usuário cadastrado.</td>
              </tr>
            ) : (
              usuarios.map((u) => {
                const ehVocê = u.id === usuarioLogado?.id;
                const ativoAtual = u.ativo ?? true;
                return (
                  <tr key={u.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900 dark:text-gray-100">
                        {u.nome} {ehVocê && <span className="font-normal text-gray-400 dark:text-gray-500">(você)</span>}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{u.email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          u.role === 'ADMIN'
                            ? 'bg-brand-100 dark:bg-brand-600/25 text-brand-700 dark:text-brand-200'
                            : u.role === 'LIBERACAO'
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                              : u.role === 'VENDEDOR'
                                ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300'
                                : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {roleLabel[u.role] ?? u.role}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {!restritoACarteira(u.role) ? (
                        <span className="text-gray-400 dark:text-gray-500">Todas</span>
                      ) : (
                        u.carteira?.nome ?? <span className="text-amber-600 dark:text-amber-400">Sem carteira</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          ativoAtual ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'
                        }`}
                      >
                        {ativoAtual ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatData(u.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-3">
                        <button
                          onClick={() => {
                            setUsuarioEditando(u);
                            setModalAberto(true);
                          }}
                          className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleToggleAtivo(u)}
                          className="text-xs font-medium text-gray-500 dark:text-gray-400 hover:underline"
                        >
                          {ativoAtual ? 'Desativar' : 'Reativar'}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {modalAberto && (
        <ModalUsuario
          usuarioAlvo={usuarioEditando}
          carteiras={carteiras}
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
