import { useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatDataHora } from '../lib/format';
import { PageHeader } from '../components/PageHeader';
import { IconAlertTriangle, IconBell, IconCheck } from '../components/icons';
import type { Notificacao } from '../types';

const ICONES: Record<string, (props: { className?: string }) => ReactNode> = {
  PAGAMENTO_NAO_REGISTRADO: (p) => <IconAlertTriangle {...p} />,
  VENCIMENTO_PROXIMO: (p) => <IconBell {...p} />,
  PAGAMENTO_REGISTRADO: (p) => <IconCheck {...p} />,
};

const CORES_ICONE: Record<string, string> = {
  PAGAMENTO_NAO_REGISTRADO: 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300',
  VENCIMENTO_PROXIMO: 'bg-blue-100 dark:bg-blue-900/40 text-blue-700 dark:text-blue-300',
  PAGAMENTO_REGISTRADO: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-700 dark:text-emerald-300',
};

export default function Notificacoes() {
  const [notificacoes, setNotificacoes] = useState<Notificacao[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Notificacao[]>('/notificacoes');
      setNotificacoes(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar as notificações.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function marcarComoLida(id: string) {
    try {
      await api.patch(`/notificacoes/${id}/lida`, {});
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível marcar como lida.');
    }
  }

  async function marcarTodasLidas() {
    try {
      await api.patch('/notificacoes/marcar-todas-lidas', {});
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível marcar as notificações como lidas.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Central de notificações"
        subtitle="Pagamentos e vencimentos que precisam de atenção"
        actions={
          <button
            onClick={marcarTodasLidas}
            className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
          >
            Marcar todas como lidas
          </button>
        }
      />

      {erro && <p className="text-sm text-red-600 dark:text-red-400">{erro}</p>}

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        {carregando ? (
          <p className="px-5 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</p>
        ) : notificacoes.length === 0 ? (
          <p className="px-5 py-6 text-center text-gray-400 dark:text-gray-500">Nenhuma notificação por aqui.</p>
        ) : (
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {notificacoes.map((n) => (
              <li key={n.id} className={`px-5 py-4 ${n.lida ? 'opacity-60' : ''}`}>
                <div className="flex items-start justify-between gap-4">
                  <Link to={`/emprestimos/${n.emprestimoId}`} className="flex flex-1 items-start gap-3">
                    <span className={`mt-0.5 flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full ${CORES_ICONE[n.tipo] ?? 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
                      {ICONES[n.tipo]?.({ className: 'h-4 w-4' })}
                    </span>
                    <span>
                      <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{n.cliente?.nomeCompleto}</p>
                      <p className="mt-0.5 text-sm text-gray-600 dark:text-gray-400">{n.mensagem}</p>
                      <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">{formatDataHora(n.createdAt)}</p>
                    </span>
                  </Link>
                  {!n.lida && (
                    <button
                      onClick={() => marcarComoLida(n.id)}
                      className="whitespace-nowrap text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                    >
                      Marcar como lida
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
