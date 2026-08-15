import { IconStar, IconThumbsDown } from './icons';

const CORES: Record<string, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800',
  PAGO: 'bg-emerald-100 text-emerald-800',
  ATRASADO: 'bg-red-100 text-red-800',
  PARCIAL: 'bg-blue-100 text-blue-800',
  CANCELADO: 'bg-gray-100 text-gray-600',
  ATIVO: 'bg-emerald-100 text-emerald-800',
  QUITADO: 'bg-blue-100 text-blue-800',
  EM_ANALISE: 'bg-amber-100 text-amber-800',
};

export function StatusBadge({ status, label }: { status: string; label: string }) {
  const cor = CORES[status] || 'bg-gray-100 text-gray-700';
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${cor}`}>
      {label}
    </span>
  );
}

const CORES_CLASSIFICACAO: Record<string, string> = {
  BOM: 'bg-emerald-100 text-emerald-800',
  RUIM: 'bg-red-100 text-red-800',
  NEUTRO: 'bg-gray-100 text-gray-600',
};

/** Selo de classificação de relacionamento do cliente (bom/ruim/neutro). */
export function ClassificacaoBadge({ classificacao, label }: { classificacao: string; label: string }) {
  const cor = CORES_CLASSIFICACAO[classificacao] || 'bg-gray-100 text-gray-600';
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${cor}`}>
      {classificacao === 'BOM' && <IconStar className="h-3 w-3" />}
      {classificacao === 'RUIM' && <IconThumbsDown className="h-3 w-3" />}
      {label}
    </span>
  );
}
