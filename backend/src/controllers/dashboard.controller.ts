import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { escopoCarteiraCliente } from '../utils/escopoCarteira';
import { intervaloVencimentoHoje } from '../services/calculo.service';
import { descriptografarCliente } from '../services/clienteCripto.service';
import { registrarLog } from '../services/auditoria.service';
import { gerarPdfTabela, gerarXlsxTabela, type TabelaRelatorio } from '../services/relatorioExport.service';

export async function resumoDashboard(req: Request, res: Response) {
  // Vencimento é gravado como meia-noite UTC do dia de calendário — ver
  // intervaloVencimentoHoje em calculo.service.ts (setHours local deixava as
  // parcelas de hoje de fora num servidor em BRT).
  const { inicio: inicioHoje } = intervaloVencimentoHoje();
  const { fim: em7Dias } = intervaloVencimentoHoje(new Date(), 7);

  // Operador só vê os números da própria carteira; admin vê tudo (ou filtra
  // por ?carteiraId=). Ver escopoCarteira.ts. Sem isso, um OPERADOR veria os
  // totais da empresa inteira no dashboard, não só da carteira dele.
  const escopo = escopoCarteiraCliente(req);
  const filtroCliente = Object.keys(escopo).length > 0 ? { cliente: escopo } : {};

  // dataLiberacao != null é o sinal de que o dinheiro realmente saiu (ver
  // anexarComprovanteLiberacao) — empréstimos EM_ANALISE (pendentes de
  // liberação) têm valorLiberado preenchido desde a criação (copiado do
  // pacote) mas ainda não desembolsado, então precisam ficar de fora de
  // qualquer soma "quanto já foi emprestado"/"quanto está em aberto", senão
  // o dashboard mostraria dinheiro que nunca saiu como se já estivesse indo.
  const filtroDesembolsado = { emprestimo: { dataLiberacao: { not: null }, ...filtroCliente } };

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
    prisma.cliente.count({ where: escopo }),
    // Em andamento: ATIVO e ATRASADO (o status do empréstimo agora acompanha as parcelas).
    prisma.emprestimo.count({ where: { status: { in: ['ATIVO', 'ATRASADO'] }, ...filtroCliente } }),
    prisma.emprestimo.count({ where: { status: 'QUITADO', ...filtroCliente } }),
    prisma.emprestimo.aggregate({
      _sum: { valorLiberado: true },
      where: { dataLiberacao: { not: null }, ...filtroCliente },
    }),
    prisma.parcela.findMany({
      where: filtroDesembolsado,
      select: { status: true, valorPrevisto: true, valorPago: true, valorAtualizado: true, dataVencimento: true },
    }),
    prisma.parcela.findMany({
      where: { status: 'ATRASADO', ...filtroDesembolsado },
      select: { emprestimo: { select: { clienteId: true } } },
      distinct: ['emprestimoId'],
    }),
    prisma.notificacao.count({ where: { tipo: 'PAGAMENTO_NAO_REGISTRADO', lida: false, ...filtroCliente } }),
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

  // Mesmo escopo por carteira do resumoDashboard — ver comentário lá.
  const escopo = escopoCarteiraCliente(req);
  const filtroCliente = Object.keys(escopo).length > 0 ? { cliente: escopo } : {};

  const [emprestimos, pagamentos, novosClientesRaw, novosEmprestimosRaw] = await Promise.all([
    prisma.emprestimo.findMany({
      // dataLiberacao != null: mesmo motivo do resumoDashboard — só conta
      // como "emprestado" o que de fato foi desembolsado, não o que ainda
      // está parado na fila de liberação.
      where: { dataContratacao: { gte: inicioPeriodo }, dataLiberacao: { not: null }, ...filtroCliente },
      select: { dataContratacao: true, valorLiberado: true },
    }),
    prisma.pagamento.findMany({
      where: { dataPagamento: { gte: inicioPeriodo }, ...filtroCliente },
      select: { dataPagamento: true, valorPago: true },
    }),
    // Crescimento: novos clientes cadastrados por mês (independente de já
    // terem empréstimo ou não).
    prisma.cliente.findMany({
      where: { createdAt: { gte: inicioPeriodo }, ...escopo },
      select: { createdAt: true },
    }),
    // Crescimento: novos contratos por mês — aqui conta TODO empréstimo
    // criado no período, mesmo que ainda esteja pendente de liberação ou
    // tenha sido cancelado depois; ao contrário do "totalEmprestado" acima,
    // a ideia não é somar dinheiro desembolsado, é mostrar volume de negócio
    // fechado mês a mês (o mês mais recente ficaria artificialmente baixo se
    // exigisse dataLiberacao preenchida, já que parte pode ainda estar na
    // fila de liberação).
    prisma.emprestimo.findMany({
      where: { dataContratacao: { gte: inicioPeriodo }, ...filtroCliente },
      select: { dataContratacao: true },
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

  const novosClientesPorMes = new Map<string, number>();
  for (const c of novosClientesRaw) {
    const k = chaveMes(new Date(c.createdAt));
    novosClientesPorMes.set(k, (novosClientesPorMes.get(k) ?? 0) + 1);
  }

  const novosEmprestimosPorMes = new Map<string, number>();
  for (const e of novosEmprestimosRaw) {
    const k = chaveMes(new Date(e.dataContratacao));
    novosEmprestimosPorMes.set(k, (novosEmprestimosPorMes.get(k) ?? 0) + 1);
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
      novosClientes: novosClientesPorMes.get(k) ?? 0,
      novosEmprestimos: novosEmprestimosPorMes.get(k) ?? 0,
    });
  }

  res.json(serie);
}

const SELECT_CLIENTE_BASICO = { id: true, nomeCompleto: true, telefone: true } as const;

function resumoCliente(cliente: { id: string; nomeCompleto: string; telefone: string | null }) {
  const decifrado = descriptografarCliente(cliente);
  return { id: cliente.id, nome: decifrado.nomeCompleto, telefone: decifrado.telefone };
}

/**
 * Monta as 3 listas do relatório de carteira (não pagou / vence hoje / em
 * dia), já respeitando o escopo de quem pediu (ver escopoCarteira.ts).
 * Compartilhado entre o endpoint JSON (relatorioCarteira) e a exportação em
 * PDF/Excel (exportarRelatorioCarteira) — a consulta é a mesma, só muda o
 * formato da resposta.
 */
async function buscarListasCarteira(req: Request) {
  const escopo = escopoCarteiraCliente(req);
  const filtroCliente = Object.keys(escopo).length > 0 ? { cliente: escopo } : {};

  const { inicio: inicioHoje, fim: fimHoje } = intervaloVencimentoHoje();

  const [parcelasAtrasadas, parcelasVenceHoje, clientesComEmprestimoAtivo] = await Promise.all([
    // Quem não pagou: parcela(s) já vencida(s) e ainda em aberto.
    prisma.parcela.findMany({
      where: { status: 'ATRASADO', emprestimo: { dataLiberacao: { not: null }, ...filtroCliente } },
      select: {
        id: true,
        valorAtualizado: true,
        valorPago: true,
        dataVencimento: true,
        diasAtraso: true,
        emprestimo: { select: { cliente: { select: SELECT_CLIENTE_BASICO } } },
      },
      orderBy: { dataVencimento: 'asc' },
    }),
    // Quem precisa pagar até o final do dia: parcela vence hoje, ainda não quitada.
    prisma.parcela.findMany({
      where: {
        status: { in: ['PENDENTE', 'PARCIAL'] },
        dataVencimento: { gte: inicioHoje, lte: fimHoje },
        emprestimo: { dataLiberacao: { not: null }, ...filtroCliente },
      },
      select: {
        id: true,
        valorAtualizado: true,
        valorPago: true,
        horaLimite: true,
        emprestimo: { select: { cliente: { select: SELECT_CLIENTE_BASICO } } },
      },
      orderBy: { horaLimite: 'asc' },
    }),
    // Base para "em dia": todo cliente com empréstimo em andamento no escopo
    // (o filtro de atraso é aplicado depois, em memória, subtraindo quem já
    // apareceu na lista de "não pagou" acima).
    prisma.cliente.findMany({
      where: { ...escopo, emprestimos: { some: { status: { in: ['ATIVO', 'ATRASADO'] } } } },
      select: SELECT_CLIENTE_BASICO,
      orderBy: { nomeCompleto: 'asc' },
    }),
  ]);

  const naoPagou = parcelasAtrasadas.map((p) => ({
    ...resumoCliente(p.emprestimo.cliente),
    parcelaId: p.id,
    valorDevido: Number(p.valorAtualizado) - Number(p.valorPago),
    dataVencimento: p.dataVencimento,
    diasAtraso: p.diasAtraso,
  }));

  const venceHoje = parcelasVenceHoje.map((p) => ({
    ...resumoCliente(p.emprestimo.cliente),
    parcelaId: p.id,
    valorDevido: Number(p.valorAtualizado) - Number(p.valorPago),
    horaLimite: p.horaLimite,
  }));

  const idsComAtraso = new Set(naoPagou.map((c) => c.id));
  const emDia = clientesComEmprestimoAtivo.filter((c) => !idsComAtraso.has(c.id)).map(resumoCliente);

  return { naoPagou, venceHoje, emDia };
}

/**
 * Relatório simples do dia a dia, disponível pra qualquer usuário (não só
 * ADMIN — ver dashboard.routes.ts, sem permitir('ADMIN')): quem não pagou
 * (parcela atrasada), quem precisa pagar até o final do dia (vence hoje) e
 * quem está em dia (resto da carteira, sem atraso). Operador só vê a própria
 * carteira; admin vê tudo ou filtra por ?carteiraId= — mesmo escopo do
 * resumoDashboard, ver escopoCarteira.ts.
 */
export async function relatorioCarteira(req: Request, res: Response) {
  const { naoPagou, venceHoje, emDia } = await buscarListasCarteira(req);

  res.json({
    naoPagou: { total: naoPagou.length, clientes: naoPagou },
    venceHoje: { total: venceHoje.length, clientes: venceHoje },
    emDia: { total: emDia.length, clientes: emDia },
  });
}

/**
 * Mesmo relatório acima, mas em PDF/Excel — pensado pra baixar e mandar nos
 * grupos avisando quem ainda não pagou. Uma tabela só, com uma coluna
 * "Situação" que junta os 3 grupos (mais prático pra exportar/filtrar do que
 * 3 arquivos separados).
 */
const exportarQuerySchema = z.object({ formato: z.enum(['pdf', 'xlsx']).default('pdf') });

export async function exportarRelatorioCarteira(req: Request, res: Response) {
  const { formato } = exportarQuerySchema.parse(req.query);
  const { naoPagou, venceHoje, emDia } = await buscarListasCarteira(req);

  // Se a busca ficou restrita a uma carteira só (operador, ou admin com
  // ?carteiraId=), nomeia o relatório com o nome dela em vez de deixar
  // genérico — ajuda a identificar o arquivo depois de baixado.
  const escopo = escopoCarteiraCliente(req);
  const carteiraIdFiltro = typeof escopo.carteiraId === 'string' ? escopo.carteiraId : null;
  const carteiraFiltrada = carteiraIdFiltro
    ? await prisma.carteira.findUnique({ where: { id: carteiraIdFiltro }, select: { nome: true } })
    : null;

  const linhas = [
    ...naoPagou.map((c) => ({
      situacao: 'Não pagou',
      cliente: c.nome,
      telefone: c.telefone ?? '-',
      valorDevido: c.valorDevido,
      detalhe: `${c.diasAtraso} dia(s) em atraso`,
    })),
    ...venceHoje.map((c) => ({
      situacao: 'Vence hoje',
      cliente: c.nome,
      telefone: c.telefone ?? '-',
      valorDevido: c.valorDevido,
      detalhe: `Até ${c.horaLimite}`,
    })),
    ...emDia.map((c) => ({
      situacao: 'Em dia',
      cliente: c.nome,
      telefone: c.telefone ?? '-',
      valorDevido: 0,
      detalhe: '-',
    })),
  ];

  const tabela: TabelaRelatorio = {
    titulo: 'Relatório da carteira',
    subtitulo: carteiraFiltrada ? `Carteira: ${carteiraFiltrada.nome}` : 'Todas as carteiras',
    colunas: [
      { chave: 'situacao', titulo: 'Situação', peso: 1 },
      { chave: 'cliente', titulo: 'Cliente', peso: 2 },
      { chave: 'telefone', titulo: 'Telefone', peso: 1.2 },
      { chave: 'valorDevido', titulo: 'Valor devido', peso: 1, formato: 'moeda' },
      { chave: 'detalhe', titulo: 'Detalhe', peso: 1.3 },
    ],
    linhas,
  };

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'EXPORT_RELATORIO_CARTEIRA',
    entidade: 'Relatorio',
    entidadeId: 'relatorio-carteira',
    detalhes: { formato, linhas: linhas.length, carteiraId: carteiraIdFiltro },
  });

  if (formato === 'xlsx') {
    await gerarXlsxTabela(res, 'relatorio-carteira', tabela);
  } else {
    gerarPdfTabela(res, 'relatorio-carteira', tabela);
  }
}
