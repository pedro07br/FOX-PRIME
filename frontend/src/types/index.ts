export type Role = 'ADMIN' | 'OPERADOR' | 'LIBERACAO' | 'VENDEDOR';

/** Usuário resumido, como vem em "Cadastrado por" / "Registrado por". */
export interface UsuarioResumo {
  id: string;
  nome: string;
}

export interface Carteira {
  id: string;
  nome: string;
  descricao?: string | null;
  ativo: boolean;
  createdAt?: string;
  updatedAt?: string;
  _count?: { clientes: number; usuarios: number };
  usuarios?: { id: string; nome: string; ativo: boolean }[];
}

export interface Usuario {
  id: string;
  nome: string;
  email: string;
  role: Role;
  ativo?: boolean;
  createdAt?: string;
  // Só relevante pra OPERADOR e VENDEDOR — ver Carteira. ADMIN não usa (acesso total).
  carteiraId?: string | null;
  carteira?: { id: string; nome: string } | null;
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
  // Modelo, cor e placa do veículo atual (texto livre).
  veiculo?: string | null;
  // Última edição do cadastro depois de criado (endereço, telefone,
  // veículo...). Usado pra avisar quem cobra que algo mudou.
  dadosAlteradosEm?: string | null;
  classificacao?: ClassificacaoCliente;
  classificacaoAutomatica?: ClassificacaoCliente;
  classificacaoManual?: ClassificacaoCliente | null;
  // Nulo = sem carteira atribuída ainda (só ADMIN enxerga esse caso).
  carteiraId?: string | null;
  carteira?: { id: string; nome: string } | null;
  // Quem cadastrou (nulo em clientes antigos sem registro — a tela mostra "—").
  criadoPor?: UsuarioResumo | null;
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

/** Uma edição do cadastro do cliente (GET /clientes/:id/alteracoes). */
export interface ClienteAlteracao {
  id: string;
  data: string;
  usuario?: { id: string; nome: string } | null;
  camposAlterados: string[];
  motivo?: string | null;
  // Nulo em registros antigos, de antes do histórico guardar os valores.
  alteracoes: { campo: string; antes: string | null; depois: string | null }[] | null;
}

export type TipoDocumento =
  | 'IDENTIFICACAO'
  | 'CPF'
  | 'COMPROVANTE_RESIDENCIA'
  | 'COMPROVANTE_RENDA'
  | 'CONTRATO'
  | 'COMPLEMENTAR'
  | 'COMPROVANTE_LIBERACAO'
  | 'COMPROVANTE_PAGAMENTO'
  | 'OUTRO';

export interface Documento {
  id: string;
  clienteId: string;
  emprestimoId?: string | null;
  tipo: TipoDocumento;
  nomeOriginal: string;
  // Quem anexou. No comprovante de liberação, é quem liberou o empréstimo.
  enviadoPor?: UsuarioResumo | null;
  createdAt: string;
}

export type StatusEmprestimo = 'EM_ANALISE' | 'ATIVO' | 'QUITADO' | 'ATRASADO' | 'CANCELADO';
export type TipoJuros = 'SIMPLES' | 'COMPOSTO' | 'TOTAL';
export type TipoContrato = 'MENSAL' | 'DIARIO';
export type TipoMultaHora = 'FIXO' | 'PERCENTUAL';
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
  multaHoraAtrasoTipo: TipoMultaHora;
  multaHoraAtrasoValor: string | number;
  multaHoraAtrasoLimiteVezes: number;
  ativo: boolean;
  createdAt: string;
  // Calculado pelo backend a partir dos campos acima (não vem do formulário) —
  // quanto o cliente pagaria ao final, nas condições cadastradas.
  valorJurosEstimado?: number;
  valorTotalEstimado?: number;
  valorParcelaEstimado?: number;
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
  multaHoraAtrasoTipo: TipoMultaHora;
  multaHoraAtrasoValor: string | number;
  multaHoraAtrasoLimiteVezes: number;
  formaPagamento: FormaPagamento;
  status: StatusEmprestimo;
  observacoes?: string | null;
  // Quem cadastrou o contrato.
  criadoPor?: UsuarioResumo | null;
  createdAt: string;
  parcelas?: Parcela[];
  pagamentos?: Pagamento[];
  // Preenchido quando este contrato é renovação de um empréstimo anterior
  // (já quitado) do mesmo cliente. renovacoes é o inverso: pra qual(is)
  // contrato(s) este foi renovado (normalmente no máximo 1).
  renovadoDeId?: string | null;
  renovadoDe?: { id: string; numero: number; status: StatusEmprestimo } | null;
  renovacoes?: { id: string; numero: number; status: StatusEmprestimo }[];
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
  horasAtraso: number;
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
  documentos?: Documento[];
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
  novosClientes: number;
  novosEmprestimos: number;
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

export interface ClienteRelatorioCarteira {
  id: string;
  nome: string;
  telefone?: string | null;
  parcelaId?: string;
  valorDevido?: number;
  dataVencimento?: string;
  diasAtraso?: number;
  horaLimite?: string;
}

export interface RelatorioCarteira {
  naoPagou: { total: number; clientes: ClienteRelatorioCarteira[] };
  venceHoje: { total: number; clientes: ClienteRelatorioCarteira[] };
  emDia: { total: number; clientes: ClienteRelatorioCarteira[] };
}
