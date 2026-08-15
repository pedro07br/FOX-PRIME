import cron from 'node-cron';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import {
  calcularDiasAtraso,
  calcularEncargoHora,
  calcularHorasAtraso,
  calcularJurosAtraso,
  round2,
} from '../services/calculo.service';
import {
  criarNotificacao,
  mensagemPagamentoNaoRegistrado,
  mensagemVencimentoProximo,
} from '../services/notificacao.service';
import { recalcularClassificacaoClientes } from '../services/classificacaoCliente.service';

/**
 * Job de verificacao automatica de vencimentos (Controle de Pagamentos e Alertas).
 *
 * A cada execucao:
 * 1. Para parcelas PENDENTE/PARCIAL/ATRASADO, recalcula os encargos em duas
 *    camadas (ver calculo.service.ts):
 *    a) Multa por hora, do horário-limite até meia-noite do PRÓPRIO dia do
 *       vencimento — a parcela continua PENDENTE/PARCIAL nessa janela, só
 *       acumulando o valor por hora (se o pacote/empréstimo tiver essa
 *       camada configurada).
 *    b) A partir de meia-noite (1º dia de atraso "de verdade"), marca como
 *       ATRASADO, soma multa fixa + juros de mora por dia (por cima do que
 *       já tiver acumulado na camada de hora) e dispara a notificação
 *       "Pagamento não registrado" (uma unica vez por parcela).
 * 2. Para parcelas PENDENTE que vencem hoje, dispara um lembrete de
 *    "vencimento proximo" (uma unica vez por parcela).
 *
 * O job NUNCA presume que o cliente esta inadimplente: ele so alerta o
 * responsavel para conferir se o pagamento foi feito e ainda nao registrado.
 */
export async function verificarVencimentos(): Promise<{ atrasadas: number; lembretesHoje: number }> {
  const agora = new Date();
  const inicioHoje = new Date(agora);
  inicioHoje.setHours(0, 0, 0, 0);
  const fimHoje = new Date(agora);
  fimHoje.setHours(23, 59, 59, 999);

  let contadorAtrasadas = 0;
  let contadorLembretes = 0;
  const clientesParaReclassificar = new Set<string>();

  // 1) Parcelas que passaram do horario limite e ainda nao foram pagas
  //
  // O filtro em emprestimo.status é essencial: as parcelas já existem no
  // banco desde a criação do empréstimo, mesmo enquanto ele ainda está
  // EM_ANALISE (pendente de liberação, sem o valor ter sido enviado ao
  // cliente ainda) — sem esse filtro, um empréstimo parado na fila de
  // Liberação por alguns dias teria a primeira parcela marcada como
  // "atrasada" e geraria notificação de cobrança pra um dinheiro que nunca
  // chegou a sair. Também exclui CANCELADO/QUITADO pelo mesmo motivo: não
  // faz sentido cobrar atraso de um empréstimo que não está mais ativo.
  const parcelasPendentesOuParciais = await prisma.parcela.findMany({
    where: {
      status: { in: ['PENDENTE', 'PARCIAL', 'ATRASADO'] },
      emprestimo: { status: { in: ['ATIVO', 'ATRASADO'] } },
    },
    include: { emprestimo: { include: { cliente: true } } },
  });

  for (const parcela of parcelasPendentesOuParciais) {
    const horasAtraso = calcularHorasAtraso(parcela.dataVencimento, parcela.horaLimite, agora);
    const diasAtraso = calcularDiasAtraso(parcela.dataVencimento, agora);

    if (diasAtraso <= 0 && horasAtraso <= 0) continue; // ainda dentro do prazo

    const valorOriginal = Number(parcela.valorPrevisto);
    const saldoDevedor = valorOriginal - Number(parcela.valorPago);

    // Camada 1: multa por hora, congelada assim que passa de meia-noite
    // (calcularHorasAtraso já limita a janela até lá).
    const { encargoHora } = calcularEncargoHora({
      saldoDevedor,
      horasAtraso,
      tipo: parcela.emprestimo.multaHoraAtrasoTipo,
      valor: Number(parcela.emprestimo.multaHoraAtrasoValor),
      limiteVezes: parcela.emprestimo.multaHoraAtrasoLimiteVezes,
    });

    // Camada 2: multa fixa + juros de mora por dia, só a partir do 1º dia
    // de atraso (diasAtraso > 0, ou seja, já passou meia-noite).
    const { jurosTotal: jurosTotalDia } =
      diasAtraso > 0
        ? calcularJurosAtraso({
            valorOriginal,
            saldoDevedor,
            diasAtraso,
            multaAtrasoPercentual: Number(parcela.emprestimo.multaAtrasoPercentual),
            jurosAtrasoDiaPercentual: Number(parcela.emprestimo.jurosAtrasoDiaPercentual),
          })
        : { jurosTotal: 0 };

    const jurosTotal = round2(encargoHora + jurosTotalDia);
    const valorAtualizado = round2(valorOriginal + jurosTotal);

    // Só vira ATRASADO a partir do 1º dia de atraso (depois de meia-noite).
    // Nas horas entre o horário-limite e meia-noite do próprio dia do
    // vencimento, a parcela continua PENDENTE (ou PARCIAL) — só acumulando a
    // multa por hora, sem entrar no "modo cobrança" de fato ainda.
    const novoStatus: typeof parcela.status =
      diasAtraso > 0 ? (parcela.status === 'PARCIAL' ? 'PARCIAL' : 'ATRASADO') : parcela.status;

    // updateMany com guarda de status (em vez de update por id) evita que o
    // job sobrescreva uma parcela que acabou de ser paga por um operador
    // entre a leitura acima e esta escrita — se o status já não for mais
    // PENDENTE/PARCIAL/ATRASADO, a condição não bate e nada é alterado.
    const { count } = await prisma.parcela.updateMany({
      where: { id: parcela.id, status: { in: ['PENDENTE', 'PARCIAL', 'ATRASADO'] } },
      data: {
        status: novoStatus,
        horasAtraso,
        diasAtraso,
        jurosAtraso: jurosTotal,
        valorAtualizado,
      },
    });

    if (count === 0) continue; // pagamento chegou entre a leitura e a escrita — nada a fazer

    // A partir daqui, só o que já virou ATRASADO de fato (1º dia+) entra na
    // contagem/reclassificação/notificação — a janela de horas do mesmo dia
    // é só acúmulo de valor, ainda não é "cobrança" pra esses efeitos.
    if (diasAtraso > 0) {
      contadorAtrasadas++;
      clientesParaReclassificar.add(parcela.emprestimo.clienteId);

      if (!parcela.notificacaoAtrasoEnviada) {
        await criarNotificacao({
          tipo: 'PAGAMENTO_NAO_REGISTRADO',
          clienteId: parcela.emprestimo.clienteId,
          emprestimoId: parcela.emprestimoId,
          parcelaId: parcela.id,
          mensagem: mensagemPagamentoNaoRegistrado(parcela.emprestimo.cliente.nomeCompleto, parcela.horaLimite),
        });

        await prisma.parcela.update({
          where: { id: parcela.id },
          data: { notificacaoAtrasoEnviada: true },
        });
      }
    }
  }

  // 2) Parcelas que vencem hoje (lembrete preventivo, ainda dentro do prazo)
  // Mesmo motivo do filtro acima: não faz sentido lembrar de cobrar uma
  // parcela de um empréstimo que ainda nem foi liberado pro cliente.
  const parcelasVencemHoje = await prisma.parcela.findMany({
    where: {
      status: 'PENDENTE',
      dataVencimento: { gte: inicioHoje, lte: fimHoje },
      emprestimo: { status: { in: ['ATIVO', 'ATRASADO'] } },
    },
    include: {
      emprestimo: { include: { cliente: true } },
      notificacoes: { where: { tipo: 'VENCIMENTO_PROXIMO' } },
    },
  });

  for (const parcela of parcelasVencemHoje) {
    if (parcela.notificacoes.length > 0) continue; // ja foi avisado hoje

    await criarNotificacao({
      tipo: 'VENCIMENTO_PROXIMO',
      clienteId: parcela.emprestimo.clienteId,
      emprestimoId: parcela.emprestimoId,
      parcelaId: parcela.id,
      mensagem: mensagemVencimentoProximo(parcela.emprestimo.cliente.nomeCompleto, parcela.horaLimite),
    });

    contadorLembretes++;
  }

  if (clientesParaReclassificar.size > 0) {
    await recalcularClassificacaoClientes(clientesParaReclassificar);
  }

  return { atrasadas: contadorAtrasadas, lembretesHoje: contadorLembretes };
}

export function iniciarJobVerificacaoVencimentos() {
  const expressao = env.VENCIMENTO_CRON;

  cron.schedule(
    expressao,
    async () => {
      try {
        const resultado = await verificarVencimentos();
        if (resultado.atrasadas || resultado.lembretesHoje) {
          console.log(
            `[JOB VENCIMENTOS] ${resultado.atrasadas} parcela(s) atrasada(s) atualizada(s), ${resultado.lembretesHoje} lembrete(s) de vencimento hoje enviado(s).`,
          );
        }
      } catch (err) {
        console.error('[JOB VENCIMENTOS] Falha na execução:', err);
      }
    },
    {
      name: 'verificacao-vencimentos',
      // Evita que duas execuções se sobreponham caso uma verificação demore
      // mais que o intervalo do cron (ex: banco lento, muitas parcelas).
      noOverlap: true,
    },
  );

  console.log(`[JOB VENCIMENTOS] Agendado com expressão cron "${expressao}".`);
}
