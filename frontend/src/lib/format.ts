export function formatMoeda(valor: string | number | null | undefined): string {
  const numero = Number(valor ?? 0);
  return numero.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Percentuais (taxa de juros, multa, mora) são gravados com até 4 casas
// decimais (ex.: 4,1656%). Mostra todas as casas que existirem, sem zeros
// sobrando: 5 -> "5%", 4.1656 -> "4,1656%".
export function formatPercentual(valor: string | number | null | undefined): string {
  const numero = Number(valor ?? 0);
  return `${numero.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 4 })}%`;
}

// Datas sem hora (vencimento, contratação, data de pagamento digitada num
// <input type="date">) são gravadas como meia-noite UTC do dia escolhido
// ("2026-12-02" -> 2026-12-02T00:00:00.000Z). Formatadas no fuso do
// navegador (Brasília, UTC-3), viravam 01/12 — um dia ANTES do vencimento
// real, o que fazia a parcela parecer "vencida ontem e sem juros". Para esses
// valores, o dia é lido em UTC, que é o dia de calendário que foi digitado.
function ehDataSemHora(d: Date): boolean {
  return (
    d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0 && d.getUTCMilliseconds() === 0
  );
}

export function formatData(data: string | Date | null | undefined): string {
  if (!data) return '-';
  const d = typeof data === 'string' ? new Date(data) : data;
  if (Number.isNaN(d.getTime())) return '-';
  return d.toLocaleDateString('pt-BR', ehDataSemHora(d) ? { timeZone: 'UTC' } : undefined);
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
  TOTAL: 'Total',
};

// Multiplicador do valor no juros TOTAL: 100% -> 2 (o cliente paga 2x).
export function multiplicadorJurosTotal(taxa: string | number): number {
  return 1 + Number(taxa ?? 0) / 100;
}

// Texto da taxa conforme o tipo de juros:
// SIMPLES/COMPOSTO -> "4,1656% por parcela (simples)"
// TOTAL            -> "100% sobre o valor (2x)"
export function formatTaxaJuros(taxa: string | number, tipoJuros: string): string {
  if (tipoJuros === 'TOTAL') {
    const mult = multiplicadorJurosTotal(taxa).toLocaleString('pt-BR', { maximumFractionDigits: 4 });
    return `${formatPercentual(taxa)} sobre o valor (${mult}x)`;
  }
  return `${formatPercentual(taxa)} por parcela (${(tipoJurosLabel[tipoJuros] ?? tipoJuros).toLowerCase()})`;
}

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

// Nome legível dos campos do cadastro de cliente — usado no histórico de
// alterações e no aviso de "cadastro alterado" pra quem cobra.
export const campoClienteLabel: Record<string, string> = {
  nomeCompleto: 'Nome',
  cpf: 'CPF',
  rg: 'RG',
  dataNascimento: 'Data de nascimento',
  telefone: 'Telefone',
  whatsapp: 'WhatsApp',
  email: 'E-mail',
  cep: 'CEP',
  endereco: 'Endereço',
  numero: 'Número',
  complemento: 'Complemento',
  bairro: 'Bairro',
  cidade: 'Cidade',
  estado: 'Estado',
  veiculo: 'Veículo',
  profissao: 'Profissão',
  renda: 'Renda',
  observacoes: 'Observações',
  carteiraId: 'Carteira',
};

// Por quantos dias um cadastro editado continua sinalizado como "alterado
// recentemente" nas listas usadas por quem cobra.
export const DIAS_AVISO_CADASTRO_ALTERADO = 30;

export function cadastroAlteradoRecentemente(data: string | null | undefined): boolean {
  if (!data) return false;
  const diffMs = Date.now() - new Date(data).getTime();
  return diffMs >= 0 && diffMs <= DIAS_AVISO_CADASTRO_ALTERADO * 24 * 60 * 60 * 1000;
}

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

// Data/hora LOCAIS (do navegador, Brasília) no formato que <input type="date">
// e <input type="datetime-local"> esperam. `toISOString().slice(...)` dá a
// hora em UTC: das 21:00 em diante já virava o dia seguinte, e a data de
// pagamento era gravada 3 horas adiantada.
function doisDigitos(n: number): string {
  return String(n).padStart(2, '0');
}

export function hojeLocalISO(agora: Date = new Date()): string {
  return `${agora.getFullYear()}-${doisDigitos(agora.getMonth() + 1)}-${doisDigitos(agora.getDate())}`;
}

export function agoraLocalInput(agora: Date = new Date()): string {
  return `${hojeLocalISO(agora)}T${doisDigitos(agora.getHours())}:${doisDigitos(agora.getMinutes())}`;
}
