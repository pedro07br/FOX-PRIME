import { prisma } from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { descriptografarCliente } from './clienteCripto.service';
import { classificacaoEfetiva, type ClassificacaoCliente } from './classificacaoCliente.service';
import type { TabelaRelatorio } from './relatorioExport.service';

/**
 * Busca os dados de cada relatório e monta no formato genérico
 * (`TabelaRelatorio`) consumido pelos exportadores PDF/Excel. Cada função
 * aqui é só leitura — nenhuma delas grava nada no banco.
 */

const STATUS_EMPRESTIMO_LABEL: Record<string, string> = {
  EM_ANALISE: 'Em análise',
  ATIVO: 'Ativo',
  QUITADO: 'Quitado',
  ATRASADO: 'Atrasado',
  CANCELADO: 'Cancelado',
};

const STATUS_PARCELA_LABEL: Record<string, string> = {
  PENDENTE: 'Pendente',
  PAGO: 'Pago',
  ATRASADO: 'Atrasado',
  PARCIAL: 'Parcial',
  CANCELADO: 'Cancelado',
};

const TIPO_CONTRATO_LABEL: Record<string, string> = { MENSAL: 'Mensal', DIARIO: 'Diário' };

const FORMA_PAGAMENTO_LABEL: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  TRANSFERENCIA: 'Transferência',
  BOLETO: 'Boleto',
  CARTAO: 'Cartão',
  OUTRO: 'Outro',
};

const CLASSIFICACAO_LABEL: Record<string, string> = { BOM: 'Bom cliente', RUIM: 'Cliente ruim', NEUTRO: 'Neutro' };

function formatarPeriodo(dataInicio?: Date, dataFim?: Date): string {
  if (!dataInicio && !dataFim) return 'Todo o período';
  const ini = dataInicio ? dataInicio.toLocaleDateString('pt-BR') : '...';
  const fim = dataFim ? dataFim.toLocaleDateString('pt-BR') : '...';
  return `Período: ${ini} a ${fim}`;
}

export async function relatorioEmprestimos(filtros: {
  status?: string;
  dataInicio?: Date;
  dataFim?: Date;
}): Promise<TabelaRelatorio> {
  const where: Record<string, unknown> = {};
  if (filtros.status) where.status = filtros.status;
  if (filtros.dataInicio || filtros.dataFim) {
    const intervalo: Record<string, Date> = {};
    if (filtros.dataInicio) intervalo.gte = filtros.dataInicio;
    if (filtros.dataFim) intervalo.lte = filtros.dataFim;
    where.dataContratacao = intervalo;
  }

  const emprestimos = await prisma.emprestimo.findMany({
    where,
    include: { cliente: { select: { nomeCompleto: true, cpf: true } } },
    orderBy: { dataContratacao: 'desc' },
  });

  return {
    titulo: 'Relatório de empréstimos',
    subtitulo: `${formatarPeriodo(filtros.dataInicio, filtros.dataFim)} · ${emprestimos.length} empréstimo(s)`,
    colunas: [
      { chave: 'numero', titulo: 'Nº', peso: 0.5 },
      { chave: 'cliente', titulo: 'Cliente', peso: 2 },
      { chave: 'cpf', titulo: 'CPF', peso: 1.1 },
      { chave: 'valorLiberado', titulo: 'Valor liberado', peso: 1, formato: 'moeda' },
      { chave: 'valorTotal', titulo: 'Valor total', peso: 1, formato: 'moeda' },
      { chave: 'parcelas', titulo: 'Parcelas', peso: 0.6 },
      { chave: 'tipoContrato', titulo: 'Tipo', peso: 0.7 },
      { chave: 'status', titulo: 'Status', peso: 0.8 },
      { chave: 'dataContratacao', titulo: 'Contratação', peso: 0.8, formato: 'data' },
    ],
    linhas: emprestimos.map((e) => {
      const cliente = descriptografarCliente(e.cliente);
      return {
        numero: e.numero,
        cliente: cliente.nomeCompleto,
        cpf: cliente.cpf,
        valorLiberado: e.valorLiberado,
        valorTotal: e.valorTotal,
        parcelas: e.quantidadeParcelas,
        tipoContrato: TIPO_CONTRATO_LABEL[e.tipoContrato] ?? e.tipoContrato,
        status: STATUS_EMPRESTIMO_LABEL[e.status] ?? e.status,
        dataContratacao: e.dataContratacao,
      };
    }),
  };
}

export async function relatorioInadimplencia(): Promise<TabelaRelatorio> {
  const parcelas = await prisma.parcela.findMany({
    where: { status: 'ATRASADO' },
    include: {
      emprestimo: { include: { cliente: { select: { nomeCompleto: true, telefone: true } } } },
    },
    orderBy: { diasAtraso: 'desc' },
  });

  return {
    titulo: 'Relatório de inadimplência',
    subtitulo: `${parcelas.length} parcela(s) em atraso`,
    colunas: [
      { chave: 'cliente', titulo: 'Cliente', peso: 1.8 },
      { chave: 'telefone', titulo: 'Telefone', peso: 1 },
      { chave: 'emprestimo', titulo: 'Empréstimo Nº', peso: 0.8 },
      { chave: 'parcela', titulo: 'Parcela', peso: 0.6 },
      { chave: 'vencimento', titulo: 'Vencimento', peso: 0.8, formato: 'data' },
      { chave: 'diasAtraso', titulo: 'Dias de atraso', peso: 0.8, formato: 'numero' },
      { chave: 'valorAtualizado', titulo: 'Valor atualizado', peso: 1, formato: 'moeda' },
      { chave: 'saldoDevedor', titulo: 'Saldo devedor', peso: 1, formato: 'moeda' },
    ],
    linhas: parcelas.map((p) => {
      const cliente = descriptografarCliente(p.emprestimo.cliente);
      return {
        cliente: cliente.nomeCompleto,
        telefone: cliente.telefone ?? '-',
        emprestimo: p.emprestimo.numero,
        parcela: p.numero,
        vencimento: p.dataVencimento,
        diasAtraso: p.diasAtraso,
        valorAtualizado: p.valorAtualizado,
        // Parcela atrasada pode ter pagamento parcial — o que falta cobrar é o saldo.
        saldoDevedor: Number(p.valorAtualizado) - Number(p.valorPago),
      };
    }),
  };
}

export async function relatorioFinanceiro(filtros: { dataInicio: Date; dataFim: Date }): Promise<TabelaRelatorio> {
  const pagamentos = await prisma.pagamento.findMany({
    where: { dataPagamento: { gte: filtros.dataInicio, lte: filtros.dataFim } },
    include: {
      cliente: { select: { nomeCompleto: true } },
      emprestimo: { select: { numero: true } },
      registradoPor: { select: { nome: true } },
    },
    orderBy: { dataPagamento: 'desc' },
  });

  const totalRecebido = pagamentos.reduce((s, p) => s + Number(p.valorPago), 0);
  const totalFormatado = totalRecebido.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

  return {
    titulo: 'Relatório financeiro',
    subtitulo: `${formatarPeriodo(filtros.dataInicio, filtros.dataFim)} · Total recebido: ${totalFormatado}`,
    colunas: [
      { chave: 'data', titulo: 'Data', peso: 0.7, formato: 'data' },
      { chave: 'cliente', titulo: 'Cliente', peso: 1.8 },
      { chave: 'emprestimo', titulo: 'Empréstimo Nº', peso: 0.8 },
      { chave: 'valor', titulo: 'Valor pago', peso: 0.9, formato: 'moeda' },
      { chave: 'forma', titulo: 'Forma de pagamento', peso: 0.9 },
      { chave: 'registradoPor', titulo: 'Registrado por', peso: 1.1 },
    ],
    linhas: pagamentos.map((p) => ({
      data: p.dataPagamento,
      cliente: p.cliente.nomeCompleto, // nome não é criptografado
      emprestimo: p.emprestimo.numero,
      valor: p.valorPago,
      forma: FORMA_PAGAMENTO_LABEL[p.formaPagamento] ?? p.formaPagamento,
      registradoPor: p.registradoPor?.nome ?? '-',
    })),
  };
}

export async function relatorioExtratoCliente(clienteId: string): Promise<TabelaRelatorio> {
  const cliente = await prisma.cliente.findUnique({ where: { id: clienteId } });
  if (!cliente) throw new NotFoundError('Cliente');

  const parcelas = await prisma.parcela.findMany({
    where: { emprestimo: { clienteId } },
    include: { emprestimo: { select: { numero: true } } },
    orderBy: [{ emprestimoId: 'asc' }, { numero: 'asc' }],
  });

  const clienteDecifrado = descriptografarCliente(cliente);

  return {
    titulo: `Extrato de cliente — ${clienteDecifrado.nomeCompleto}`,
    subtitulo: `CPF: ${clienteDecifrado.cpf} · Código: ${cliente.codigo} · ${parcelas.length} parcela(s) no histórico`,
    colunas: [
      { chave: 'emprestimo', titulo: 'Empréstimo Nº', peso: 0.8 },
      { chave: 'parcela', titulo: 'Parcela', peso: 0.6 },
      { chave: 'vencimento', titulo: 'Vencimento', peso: 0.8, formato: 'data' },
      { chave: 'valorPrevisto', titulo: 'Valor previsto', peso: 0.9, formato: 'moeda' },
      { chave: 'valorPago', titulo: 'Valor pago', peso: 0.9, formato: 'moeda' },
      { chave: 'status', titulo: 'Status', peso: 0.7 },
      { chave: 'diasAtraso', titulo: 'Dias de atraso', peso: 0.7, formato: 'numero' },
    ],
    linhas: parcelas.map((p) => ({
      emprestimo: p.emprestimo.numero,
      parcela: p.numero,
      vencimento: p.dataVencimento,
      valorPrevisto: p.valorPrevisto,
      valorPago: p.valorPago,
      status: STATUS_PARCELA_LABEL[p.status] ?? p.status,
      diasAtraso: p.diasAtraso,
    })),
  };
}

export async function relatorioClassificacao(filtro?: ClassificacaoCliente): Promise<TabelaRelatorio> {
  const clientes = await prisma.cliente.findMany({ orderBy: { nomeCompleto: 'asc' } });

  const todasLinhas = clientes.map((c) => ({
    codigo: c.codigo,
    nome: c.nomeCompleto, // nome não é criptografado
    classificacao: classificacaoEfetiva(c),
    ajusteManual: c.classificacaoManual ? 'Sim' : 'Não',
  }));

  const linhas = filtro ? todasLinhas.filter((l) => l.classificacao === filtro) : todasLinhas;

  return {
    titulo: 'Relatório de clientes por classificação',
    subtitulo: `${filtro ? `Filtro: ${CLASSIFICACAO_LABEL[filtro]}` : 'Todos os clientes'} · ${linhas.length} cliente(s)`,
    colunas: [
      { chave: 'codigo', titulo: 'Código', peso: 0.6 },
      { chave: 'nome', titulo: 'Cliente', peso: 2.2 },
      { chave: 'classificacao', titulo: 'Classificação', peso: 1 },
      { chave: 'ajusteManual', titulo: 'Ajuste manual', peso: 0.9 },
    ],
    linhas: linhas.map((l) => ({ ...l, classificacao: CLASSIFICACAO_LABEL[l.classificacao] ?? l.classificacao })),
  };
}
