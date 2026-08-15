import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';

export async function resumoDashboard(_req: Request, res: Response) {
  const inicioHoje = new Date();
  inicioHoje.setHours(0, 0, 0, 0);
  const fimHoje = new Date();
  fimHoje.setHours(23, 59, 59, 999);
  const em7Dias = new Date();
  em7Dias.setDate(em7Dias.getDate() + 7);

  // dataLiberacao != null é o sinal de que o dinheiro realmente saiu (ver
  // anexarComprovanteLiberacao) — empréstimos EM_ANALISE (pendentes de
  // liberação) têm valorLiberado preenchido desde a criação (copiado do
  // pacote) mas ainda não desembolsado, então precisam ficar de fora de
  // qualquer soma "quanto já foi emprestado"/"quanto está em aberto", senão
  // o dashboard mostraria dinheiro que nunca saiu como se já estivesse indo.
  const filtroDesembolsado = { emprestimo: { dataLiberacao: { not: null } } };

  const [
    totalClientes,
    emprestimosAtivos,
    emprestimosQuitados,
    agregadoEmprestimos,
    parcelas,
    clientesInadimplentesRaw,
    pagamentosParaVerificar,
    vencimentoProximo,
  ] = await Promise.all([
    prisma.cliente.count(),
    prisma.emprestimo.count({ where: { status: 'ATIVO' } }),
    prisma.emprestimo.count({ where: { status: 'QUITADO' } }),
    prisma.emprestimo.aggregate({ _sum: { valorLiberado: true }, where: { dataLiberacao: { not: null } } }),
    prisma.parcela.findMany({
      where: filtroDesembolsado,
      select: { status: true, valorPrevisto: true, valorPago: true, valorAtualizado: true, dataVencimento: true },
    }),
    prisma.parcela.findMany({
      where: { status: 'ATRASADO', ...filtroDesembolsado },
      select: { emprestimo: { select: { clienteId: true } } },
      distinct: ['emprestimoId'],
    }),
    prisma.notificacao.count({ where: { tipo: 'PAGAMENTO_NAO_REGISTRADO', lida: false } }),
    prisma.parcela.count({
      where: { status: 'PENDENTE', dataVencimento: { gte: inicioHoje, lte: em7Dias }, ...filtroDesembolsado },
    }),
  ]);

  const valorTotalRecebido = parcelas.reduce((s, p) => s + Number(p.valorPago), 0);
  const valorTotalEmAberto = parcelas
    .filter((p) => p.status !== 'PAGO' && p.status !== 'CANCELADO')
    .reduce((s, p) => s + (Number(p.valorAtualizado) - Number(p.valorPago)), 0);
  const valorAtrasado = parcelas
    .filter((p) => p.status === 'ATRASADO')
    .reduce((s, p) => s + (Number(p.valorAtualizado) - Number(p.valorPago)), 0);
  const valorVencimentoProximo = parcelas
    .filter((p) => p.status === 'PENDENTE' && p.dataVencimento >= inicioHoje && p.dataVencimento <= em7Dias)
    .reduce((s, p) => s + Number(p.valorPrevisto), 0);

  const clientesInadimplentes = new Set(clientesInadimplentesRaw.map((p) => p.emprestimo.clienteId)).size;

  res.json({
    totalClientes,
    emprestimosAtivos,
    emprestimosQuitados,
    valorTotalEmprestado: Number(agregadoEmprestimos._sum.valorLiberado ?? 0),
    valorTotalRecebido,
    valorTotalEmAberto,
    valorAtrasado,
    valorVencimentoProximo,
    parcelasPendentes: parcelas.filter((p) => p.status === 'PENDENTE').length,
    parcelasAtrasadas: parcelas.filter((p) => p.status === 'ATRASADO').length,
    clientesInadimplentes,
    pagamentosParaVerificar: pagamentosParaVerificar + vencimentoProximo,
    detalhePagamentosParaVerificar: {
      passaramDoHorario: pagamentosParaVerificar,
      proximosDoVencimento: vencimentoProximo,
    },
  });
}

const MESES_ABREV = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const historicoQuerySchema = z.object({
  meses: z.coerce.number().int().min(1).max(24).default(6),
});

/**
 * Série histórica mensal (emprestado x recebido) para o gráfico do
 * dashboard. Busca os registros do período inteiro numa única query cada
 * (em vez de N queries agregadas por mês) e agrupa em memória — simples de
 * revisar e rápido o bastante no volume de dados de um sistema desse porte;
 * se o histórico crescer muito, dá pra trocar por um GROUP BY no banco.
 */
export async function historicoDashboard(req: Request, res: Response) {
  const { meses } = historicoQuerySchema.parse(req.query);

  const hoje = new Date();
  // Primeiro dia do mês, (meses - 1) meses atrás — inclui o mês corrente.
  const inicioPeriodo = new Date(hoje.getFullYear(), hoje.getMonth() - (meses - 1), 1);

  const [emprestimos, pagamentos] = await Promise.all([
    prisma.emprestimo.findMany({
      // dataLiberacao != null: mesmo motivo do resumoDashboard — só conta
      // como "emprestado" o que de fato foi desembolsado, não o que ainda
      // está parado na fila de liberação.
      where: { dataContratacao: { gte: inicioPeriodo }, dataLiberacao: { not: null } },
      select: { dataContratacao: true, valorLiberado: true },
    }),
    prisma.pagamento.findMany({
      where: { dataPagamento: { gte: inicioPeriodo } },
      select: { dataPagamento: true, valorPago: true },
    }),
  ]);

  const chaveMes = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

  const emprestadoPorMes = new Map<string, number>();
  for (const e of emprestimos) {
    const k = chaveMes(new Date(e.dataContratacao));
    emprestadoPorMes.set(k, (emprestadoPorMes.get(k) ?? 0) + Number(e.valorLiberado));
  }

  const recebidoPorMes = new Map<string, number>();
  for (const p of pagamentos) {
    const k = chaveMes(new Date(p.dataPagamento));
    recebidoPorMes.set(k, (recebidoPorMes.get(k) ?? 0) + Number(p.valorPago));
  }

  const serie = [];
  for (let i = meses - 1; i >= 0; i -= 1) {
    const d = new Date(hoje.getFullYear(), hoje.getMonth() - i, 1);
    const k = chaveMes(d);
    serie.push({
      mes: k,
      label: `${MESES_ABREV[d.getMonth()]}/${String(d.getFullYear()).slice(2)}`,
      totalEmprestado: emprestadoPorMes.get(k) ?? 0,
      totalRecebido: recebidoPorMes.get(k) ?? 0,
    });
  }

  res.json(serie);
}
