import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { IconPlus, IconShield, IconX } from '../components/icons';
import { formatData } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import type { Role, Usuario } from '../types';

const USUARIO_VAZIO = {
  nome: '',
  email: '',
  senha: '',
  role: 'OPERADOR' as Role,
};

function ModalUsuario({
  usuarioAlvo,
  onFechar,
  onSalvo,
}: {
  usuarioAlvo: Usuario | null;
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
      if (usuarioAlvo) {
        const payload: Record<string, unknown> = { nome: form.nome, role: form.role, ativo };
        if (form.senha) payload.senha = form.senha;
        await api.put(`/usuarios/${usuarioAlvo.id}`, payload);
      } else {
        await api.post('/usuarios', form);
      }
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar o usuário.');
    } finally {
      setSalvando(false);
    }
  }

  const campo =
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none disabled:bg-gray-50 disabled:text-gray-400';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-md flex-col rounded-xl bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">{editando ? 'Editar usuário' : 'Novo usuário'}</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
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
              {editando && <p className="mt-1 text-xs text-gray-400">O e-mail não pode ser alterado depois do cadastro.</p>}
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
              <p className="mt-1 text-xs text-gray-400">Mínimo de 8 caracteres.</p>
            </div>
            <div>
              <label className={rotulo}>Perfil de acesso</label>
              <select value={form.role} onChange={(e) => set('role', e.target.value as Role)} className={campo}>
                <option value="OPERADOR">Operador</option>
                <option value="ADMIN">Administrador</option>
              </select>
              <p className="mt-1 text-xs text-gray-400">
                Administradores podem gerenciar usuários, pacotes, excluir clientes e editar parcelas manualmente.
              </p>
            </div>
            {editando && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
                Usuário ativo (desmarcar revoga o acesso imediatamente)
              </label>
            )}
          </div>

          <div className="border-t border-gray-100 px-6 py-4">
            {erro && <p className="mb-2 text-sm text-red-600">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onFechar} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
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
    if (isAdmin) carregar();
    else setCarregando(false);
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
        <div className="flex flex-col items-center justify-center rounded-xl border border-gray-200 bg-white px-6 py-16 text-center shadow-sm">
          <IconShield className="h-8 w-8 text-gray-300" />
          <p className="mt-3 text-sm font-medium text-gray-700">Acesso restrito</p>
          <p className="mt-1 max-w-sm text-sm text-gray-500">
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

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">E-mail</th>
              <th className="px-4 py-3">Perfil</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Criado em</th>
              <th className="px-4 py-3"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {carregando ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-red-600">{erro}</td>
              </tr>
            ) : usuarios.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">Nenhum usuário cadastrado.</td>
              </tr>
            ) : (
              usuarios.map((u) => {
                const ehVocê = u.id === usuarioLogado?.id;
                const ativoAtual = u.ativo ?? true;
                return (
                  <tr key={u.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3">
                      <p className="font-medium text-gray-900">
                        {u.nome} {ehVocê && <span className="font-normal text-gray-400">(você)</span>}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{u.email}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          u.role === 'ADMIN' ? 'bg-brand-100 text-brand-700' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {u.role === 'ADMIN' ? 'Administrador' : 'Operador'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          ativoAtual ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'
                        }`}
                      >
                        {ativoAtual ? 'Ativo' : 'Inativo'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-600">{formatData(u.createdAt)}</td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-3">
                        <button
                          onClick={() => {
                            setUsuarioEditando(u);
                            setModalAberto(true);
                          }}
                          className="text-xs font-medium text-brand-600 hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleToggleAtivo(u)}
                          className="text-xs font-medium text-gray-500 hover:underline"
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
