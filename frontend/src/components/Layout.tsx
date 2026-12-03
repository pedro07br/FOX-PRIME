import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { api } from '../lib/api';
import { roleLabel } from '../lib/format';
import { pode, restritoACarteira } from '../lib/permissoes';
import type { Emprestimo, Notificacao, Role } from '../types';
import {
  IconAlertTriangle,
  IconBell,
  IconBuilding,
  IconClipboard,
  IconDashboard,
  IconFileText,
  IconLogOut,
  IconMoon,
  IconPackage,
  IconSearch,
  IconShield,
  IconStar,
  IconSun,
  IconUpload,
  IconUsers,
  IconWallet,
} from './icons';

const somenteAdmin = (r: Role | undefined) => r === 'ADMIN';
const todos = () => true;

// `visivel` decide quem vê cada item do menu (as mesmas regras protegem as
// rotas em App.tsx e, de verdade, a API).
const LINKS = [
  { to: '/', label: 'Dashboard', icon: IconDashboard, visivel: pode.verDashboard },
  { to: '/clientes', label: 'Clientes', icon: IconUsers, visivel: todos },
  { to: '/clientes/classificacao', label: 'Clientes bons/ruins', icon: IconStar, visivel: pode.verCobranca },
  { to: '/relatorio-carteira', label: 'Relatório da carteira', icon: IconClipboard, visivel: pode.verRelatorios },
  { to: '/emprestimos', label: 'Empréstimos', icon: IconWallet, visivel: todos },
  { to: '/liberacao', label: 'Liberação', icon: IconUpload, contador: 'liberacao' as const, visivel: pode.verCobranca },
  { to: '/pacotes', label: 'Pacotes', icon: IconPackage, visivel: pode.verCobranca },
  { to: '/inadimplencia', label: 'Inadimplência', icon: IconAlertTriangle, visivel: pode.verCobranca },
  {
    to: '/notificacoes',
    label: 'Notificações',
    icon: IconBell,
    contador: 'notificacoes' as const,
    visivel: pode.verCobranca,
  },
  { to: '/relatorios', label: 'Relatórios', icon: IconFileText, visivel: pode.verRelatorios },
  { to: '/carteiras', label: 'Carteiras', icon: IconBuilding, visivel: somenteAdmin },
  { to: '/usuarios', label: 'Usuários', icon: IconShield, visivel: somenteAdmin },
];

function iniciais(nome?: string): string {
  if (!nome) return '?';
  const partes = nome.trim().split(/\s+/);
  const primeiras = partes.slice(0, 2).map((p) => p[0]?.toUpperCase() ?? '');
  return primeiras.join('') || '?';
}

export function Layout({ children }: { children: ReactNode }) {
  const { usuario, logout } = useAuth();
  const { tema, alternarTema } = useTheme();
  const location = useLocation();
  const navigate = useNavigate();
  const [naoLidas, setNaoLidas] = useState<Notificacao[]>([]);
  const [pendentesLiberacao, setPendentesLiberacao] = useState<Emprestimo[]>([]);
  const [buscaGlobal, setBuscaGlobal] = useState('');

  const veCobranca = pode.verCobranca(usuario?.role);

  useEffect(() => {
    let ativo = true;
    // Vendedor não tem notificações nem tela de liberação — nada pra contar.
    if (!veCobranca) return;

    async function carregar() {
      try {
        const dados = await api.get<Notificacao[]>('/notificacoes?apenasNaoLidas=true');
        if (ativo) setNaoLidas(dados);
      } catch {
        // silencioso: nao bloquear a UI por falha de notificacao
      }
      try {
        const dados = await api.get<Emprestimo[]>('/emprestimos?status=EM_ANALISE');
        if (ativo) setPendentesLiberacao(dados);
      } catch {
        // silencioso: nao bloquear a UI por falha ao contar pendentes
      }
    }

    carregar();
    const intervalo = setInterval(carregar, 60_000);
    return () => {
      ativo = false;
      clearInterval(intervalo);
    };
  }, [location.pathname, veCobranca]);

  const contadores: Record<string, number> = {
    notificacoes: naoLidas.length,
    liberacao: pendentesLiberacao.length,
  };

  function handleBuscaGlobal(e: FormEvent) {
    e.preventDefault();
    if (!buscaGlobal.trim()) return;
    navigate(`/clientes?busca=${encodeURIComponent(buscaGlobal.trim())}`);
  }

  const linksVisiveis = LINKS.filter((l) => l.visivel(usuario?.role));

  // Item de navegação mais específico que bate com a rota atual (ex: em
  // "/clientes/classificacao" deve acender só esse item, não também "Clientes").
  const linkAtivo = [...linksVisiveis]
    .sort((a, b) => b.to.length - a.to.length)
    .find((l) =>
      l.to === '/' ? location.pathname === '/' : location.pathname === l.to || location.pathname.startsWith(`${l.to}/`),
    );

  return (
    <div className="flex h-screen bg-[#f4f5f7] dark:bg-[#0b0e14]">
      <aside className="flex w-64 flex-shrink-0 flex-col bg-sidebar">
        <div className="flex h-16 items-center gap-2.5 border-b border-sidebar-border px-5">
          <img src="/logo-icon.png" alt="Fox Prime" className="h-9 w-9 flex-shrink-0 rounded-md object-cover" />
          <span className="truncate text-base font-semibold text-white">Fox Prime</span>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {linksVisiveis.map((link) => {
            // Ativa só o item mais específico (maior `to` que bate) — evita que
            // "/clientes" e "/clientes/classificacao" fiquem os dois destacados
            // ao mesmo tempo quando a rota atual é a mais específica.
            const ativo = link === linkAtivo;
            const Icon = link.icon;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition ${
                  ativo
                    ? 'bg-sidebar-active text-sidebar-text-active'
                    : 'text-sidebar-text hover:bg-sidebar-hover hover:text-white'
                }`}
              >
                <Icon className="h-[18px] w-[18px] flex-shrink-0" />
                <span className="truncate">{link.label}</span>
                {link.contador && contadores[link.contador] > 0 && (
                  <span className="ml-auto flex-shrink-0 rounded-full bg-red-500 px-2 py-0.5 text-xs font-semibold text-white">
                    {contadores[link.contador]}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-sidebar-hover text-xs font-semibold text-white">
              {iniciais(usuario?.nome)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{usuario?.nome}</p>
              <p className="truncate text-xs text-sidebar-text">
                {!restritoACarteira(usuario?.role)
                  ? roleLabel[usuario?.role ?? ''] ?? 'Operador'
                  : usuario?.carteira?.nome ?? 'Sem carteira'}
              </p>
            </div>
            <button
              onClick={() => {
                logout();
                navigate('/login');
              }}
              title="Sair"
              className="flex-shrink-0 rounded-md p-1.5 text-sidebar-text transition hover:bg-sidebar-hover hover:text-white"
            >
              <IconLogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="flex flex-1 flex-col overflow-hidden">
        <header className="flex h-16 flex-shrink-0 items-center justify-between gap-4 border-b border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 px-6">
          <form onSubmit={handleBuscaGlobal} className="w-full max-w-sm">
            <div className="relative">
              <IconSearch className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 dark:text-gray-500" />
              <input
                value={buscaGlobal}
                onChange={(e) => setBuscaGlobal(e.target.value)}
                placeholder="Buscar cliente por nome, CPF ou telefone..."
                className="w-full rounded-lg border border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 py-2 pl-9 pr-3 text-sm text-gray-700 dark:text-gray-300 placeholder:text-gray-400 dark:placeholder:text-gray-500 focus:border-brand-500 focus:bg-white dark:focus:bg-gray-900 focus:outline-none"
              />
            </div>
          </form>

          <div className="flex flex-shrink-0 items-center gap-4">
            <button
              type="button"
              onClick={alternarTema}
              title={tema === 'dark' ? 'Mudar para modo claro' : 'Mudar para modo escuro'}
              className="rounded-full p-2 text-gray-500 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300"
            >
              {tema === 'dark' ? <IconSun className="h-5 w-5" /> : <IconMoon className="h-5 w-5" />}
            </button>
            {veCobranca && (
            <Link
              to="/notificacoes"
              title="Notificações"
              className="relative rounded-full p-2 text-gray-500 dark:text-gray-400 transition hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-700 dark:hover:text-gray-300"
            >
              <IconBell className="h-5 w-5" />
              {naoLidas.length > 0 && (
                <span className="absolute right-0.5 top-0.5 h-2 w-2 rounded-full bg-red-500" />
              )}
            </Link>
            )}
            <div className="flex items-center gap-2.5 border-l border-gray-200 dark:border-gray-800 pl-4">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-100 dark:bg-brand-600/25 text-xs font-semibold text-brand-700 dark:text-brand-200">
                {iniciais(usuario?.nome)}
              </div>
              <div className="hidden leading-tight sm:block">
                <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{usuario?.nome}</p>
                <p className="text-xs text-gray-500 dark:text-gray-400">{roleLabel[usuario?.role ?? ''] ?? 'Operador'}</p>
              </div>
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-6 py-8">{children}</div>
        </main>
      </div>
    </div>
  );
}
