import { IconStar, IconThumbsDown } from './icons';

const CORES: Record<string, string> = {
  PENDENTE: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300',
  PAGO: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300',
  ATRASADO: 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300',
  PARCIAL: 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300',
  CANCELADO: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400',
  ATIVO: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300',
  QUITADO: 'bg-blue-100 dark:bg-blue-900/40 text-blue-800 dark:text-blue-300',
  EM_ANALISE: 'bg-amber-100 dark:bg-amber-900/40 text-amber-800 dark:text-amber-300',
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  const cor = CORES[status] || 'bg-gray-100 dark:bg-gray-800 text-gray-700 dark:text-gray-300';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cor}`}>
      {label}
    </span>
  );
}

const CORES_CLASSIFICACAO: Record<string, string> = {
  BOM: 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300',
  RUIM: 'bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300',
  NEUTRO: 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400',
};

/** Selo de classificação de relacionamento do cliente (bom/ruim/neutro). */
export function ClassificacaoBadge({ classificacao, label }: { classificacao: string; label: string }) {
  const cor = CORES_CLASSIFICACAO[classificacao] || 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${cor}`}>
      {classificacao === 'BOM' && <IconStar className="h-3 w-3" />}
      {classificacao === 'RUIM' && <IconThumbsDown className="h-3 w-3" />}
      {label}
    </span>
  );
}
