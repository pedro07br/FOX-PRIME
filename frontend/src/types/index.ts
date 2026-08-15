export type Role = 'ADMIN' | 'OPERADOR';

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  role: Role;
  ativo?: boolean;
  createdAt?: string;
}

export type ClassificacaoCliente = 'NEUTRO' | 'BOM' | 'RUIM';

export interface Cliente {
  id: string;
  codigo: number;
  nomeCompleto: string;
  cpf: string;
  rg?: string | null;
  dataNascimento?: string | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  cep?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  bairro?: string | null;
  cidade?: string | null;
  estado?: string | null;
  profissao?: string | null;
  renda?: string | number | null;
  observacoes?: string | null;
  classificacao?: ClassificacaoCliente;
  classificacaoAutomatica?: ClassificacaoCliente;
  classificacaoManual?: ClassificacaoCliente | null;
  createdAt: string;
  documentos?: Documento[];
  emprestimos?: Emprestimo[];
  resumoFinanceiro?: {
    totalEmprestado: number;
    totalPago: number;
    totalEmAberto: number;
    parcelasPagas: number;
    parcelasPendentes: number;
    parcelasAtrasadas: number;
  };
}

export type TipoDocumento =
  | 'IDENTIFICACAO'
  | 'CPF'
  | 'COMPROVANTE_RESIDENCIA'
  | 'COMPROVANTE_RENDA'
  | 'CONTRATO'
  | 'COMPLEMENTAR'
  | 'COMPROVANTE_LIBERACAO'
  | 'OUTRO';

export interface Documento {
  id: string;
  clienteId: string;
  emprestimoId?: string | null;
  tipo: TipoDocumento;
  nomeOriginal: string;
  createdAt: string;
}

export type StatusEmprestimo = 'EM_ANALISE' | 'ATIVO' | 'QUITADO' | 'ATRASADO' | 'CANCELADO';
export type TipoJuros = 'SIMPLES' | 'COMPOSTO';
export type TipoContrato = 'MENSAL' | 'DIARIO';
export type FormaPagamento = 'DINHEIRO' | 'PIX' | 'TRANSFERENCIA' | 'BOLETO' | 'CARTAO' | 'OUTRO';

export interface PacoteEmprestimo {
  id: string;
  nome: string;
  descricao?: string | null;
  valorPrincipal: string | number;
  taxaJuros: string | number;
  tipoJuros: TipoJuros;
  quantidadeParcelas: number;
  tipoContrato: TipoContrato;
  horaLimitePagamento: string;
  multaAtrasoPercentual: string | number;
  jurosAtrasoDiaPercentual: string | number;
  ativo: boolean;
  createdAt: string;
}

export interface Emprestimo {
  id: string;
  numero: number;
  clienteId: string;
  cliente?: Cliente;
  pacoteId?: string | null;
  pacote?: { id: string; nome: string } | PacoteEmprestimo | null;
  documentos?: Documento[];
  valorSolicitado: string | number;
  valorLiberado: string | number;
  taxaJuros: string | number;
  tipoJuros: TipoJuros;
  tipoContrato: TipoContrato;
  quantidadeParcelas: number;
  valorParcela: string | number;
  valorTotal: string | number;
  dataContratacao: string;
  dataLiberacao?: string | null;
  primeiroVencimento: string;
  horaLimitePagamento: string;
  multaAtrasoPercentual: string | number;
  jurosAtrasoDiaPercentual: string | number;
  formaPagamento: FormaPagamento;
  status: StatusEmprestimo;
  observacoes?: string | null;
  createdAt: string;
  parcelas?: Parcela[];
  pagamentos?: Pagamento[];
}

export type StatusParcela = 'PENDENTE' | 'PAGO' | 'ATRASADO' | 'PARCIAL' | 'CANCELADO';

export interface Parcela {
  id: string;
  emprestimoId: string;
  emprestimo?: Emprestimo;
  numero: number;
  dataVencimento: string;
  horaLimite: string;
  valorPrevisto: string | number;
  valorPago: string | number;
  jurosAtraso: string | number;
  valorAtualizado: string | number;
  dataPagamento?: string | null;
  status: StatusParcela;
  diasAtraso: number;
  observacoes?: string | null;
  pagamentos?: Pagamento[];
}

export interface Pagamento {
  id: string;
  parcelaId: string;
  parcela?: { id: string; numero: number };
  emprestimoId: string;
  clienteId: string;
  cliente?: { id: string; nomeCompleto: string };
  valorPago: string | number;
  dataPagamento: string;
  formaPagamento: FormaPagamento;
  observacao?: string | null;
  registradoPor?: { id: string; nome: string };
  createdAt: string;
}

export type TipoNotificacao = 'VENCIMENTO_PROXIMO' | 'PAGAMENTO_NAO_REGISTRADO' | 'PAGAMENTO_REGISTRADO';

export interface Notificacao {
  id: string;
  tipo: TipoNotificacao;
  clienteId: string;
  cliente?: { id: string; nomeCompleto: string };
  emprestimoId: string;
  emprestimo?: { id: string; numero: number };
  parcelaId: string;
  parcela?: { id: string; numero: number; status: StatusParcela };
  mensagem: string;
  lida: boolean;
  createdAt: string;
}

export interface HistoricoMensal {
  mes: string;
  label: string;
  totalEmprestado: number;
  totalRecebido: number;
}

export interface DashboardResumo {
  totalClientes: number;
  emprestimosAtivos: number;
  emprestimosQuitados: number;
  valorTotalEmprestado: number;
  valorTotalRecebido: number;
  valorTotalEmAberto: number;
  valorAtrasado: number;
  valorVencimentoProximo: number;
  parcelasPendentes: number;
  parcelasAtrasadas: number;
  clientesInadimplentes: number;
  pagamentosParaVerificar: number;
  detalhePagamentosParaVerificar: {
    passaramDoHorario: number;
    proximosDoVencimento: number;
  };
}
