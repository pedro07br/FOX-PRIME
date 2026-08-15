export function formatMoeda(valor: string | number | null | undefined): string {
  const numero = Number(valor ?? 0);
  return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatData(data: string | Date | null | undefined): string {
  if (!data) return '-';
  const d = typeof data === 'string' ? new Date(data) : data;
  return d.toLocaleDateString('pt-BR');
}

export function formatDataHora(data: string | Date | null | undefined): string {
  if (!data) return '-';
  const d = typeof data === 'string' ? new Date(data) : data;
  return d.toLocaleString('pt-BR');
}

export const statusParcelaLabel: Record<string, string> = {
  PENDENTE: 'Pendente',
  PAGO: 'Pago',
  ATRASADO: 'Atrasado',
  PARCIAL: 'Parcial',
  CANCELADO: 'Cancelado',
};

// EM_ANALISE, no nome técnico/banco, é o estado "pendente de liberação":
// todo empréstimo nasce nesse estado e só vira ATIVO quando alguém anexa o
// comprovante de pagamento (ver painel de liberação em EmprestimoDetalhe).
export const statusEmprestimoLabel: Record<string, string> = {
  EM_ANALISE: 'Pendente de liberação',
  ATIVO: 'Ativo',
  QUITADO: 'Quitado',
  ATRASADO: 'Atrasado',
  CANCELADO: 'Cancelado',
};

export const tipoDocumentoLabel: Record<string, string> = {
  IDENTIFICACAO: 'Documento de identificação',
  CPF: 'CPF',
  COMPROVANTE_RESIDENCIA: 'Comprovante de residência',
  COMPROVANTE_RENDA: 'Comprovante de renda',
  CONTRATO: 'Contrato',
  COMPLEMENTAR: 'Complementar',
  COMPROVANTE_LIBERACAO: 'Comprovante de pagamento (liberação)',
  COMPROVANTE_PAGAMENTO: 'Comprovante de pagamento (parcela)',
  OUTRO: 'Outro',
};

export const tipoJurosLabel: Record<string, string> = {
  SIMPLES: 'Simples',
  COMPOSTO: 'Composto',
};

export const tipoMultaHoraLabel: Record<string, string> = {
  FIXO: 'Valor fixo (R$ por hora)',
  PERCENTUAL: 'Percentual (% por hora)',
};

export const formaPagamentoLabel: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  TRANSFERENCIA: 'Transferência',
  BOLETO: 'Boleto',
  CARTAO: 'Cartão',
  OUTRO: 'Outro',
};

export const tipoContratoLabel: Record<string, string> = {
  MENSAL: 'Mensal',
  DIARIO: 'Diário',
};

export const classificacaoClienteLabel: Record<string, string> = {
  BOM: 'Bom cliente',
  RUIM: 'Cliente ruim',
  NEUTRO: 'Neutro',
};

// ADMIN: acesso total. OPERADOR: só a própria carteira, sem cancelar
// empréstimo. LIBERACAO: enxerga tudo (igual admin), mas só visualiza —
// a única escrita permitida é anexar comprovante na tela de Liberação.
export const roleLabel: Record<string, string> = {
  ADMIN: 'Administrador',
  OPERADOR: 'Operador',
  LIBERACAO: 'Liberação',
};
