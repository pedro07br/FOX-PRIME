import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError, UnauthorizedError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { mensagemPagamentoRegistrado, criarNotificacao } from '../services/notificacao.service';
import { recalcularClassificacaoCliente } from '../services/classificacaoCliente.service';
import { dentroDaCarteira, escopoCarteiraCliente } from '../utils/escopoCarteira';
import { calcularEncargosParcela, round2 } from '../services/calculo.service';
import { sincronizarStatusEmprestimos } from '../services/statusEmprestimo.service';

const pagamentoSchema = z.object({
  parcelaId: z.string(),
  valorPago: z.coerce.number().positive(),
  dataPagamento: z.coerce.date().default(() => new Date()),
  formaPagamento: z.enum(['DINHEIRO', 'PIX', 'TRANSFERENCIA', 'BOLETO', 'CARTAO', 'OUTRO']),
  observacao: z.string().optional(),
});

/**
 * Registra o pagamento de uma parcela (total ou parcial).
 * Atualiza automaticamente o status da parcela e, quando todas as parcelas
 * do emprestimo estiverem pagas, marca o emprestimo como QUITADO.
 *
 * O incremento de valorPago é feito de forma atômica no banco
 * (`{ increment: ... }`) em vez de "ler o valor, somar em JS e gravar de
 * volta". Isso evita perda de atualização quando dois pagamentos da mesma
 * parcela são registrados quase ao mesmo tempo (dois operadores, ou um
 * clique duplo/retry de rede) — sem isso, o segundo registro poderia
 * sobrescrever o primeiro em vez de somar.
 */
export async function registrarPagamento(req: Request, res: Response) {
  if (!req.usuario) throw new UnauthorizedError();

  const dados = pagamentoSchema.parse(req.body);

  const parcelaExistente = await prisma.parcela.findUnique({
    where: { id: dados.parcelaId },
    include: { emprestimo: { include: { cliente: true } } },
  });

  if (!parcelaExistente) throw new NotFoundError('Parcela');
  if (!dentroDaCarteira(req, parcelaExistente.emprestimo.cliente.carteiraId)) throw new NotFoundError('Parcela');
  if (parcelaExistente.status === 'CANCELADO') {
    throw new AppError('Não é possível registrar pagamento em uma parcela cancelada.', 400);
  }
  if (parcelaExistente.status === 'PAGO') {
    throw new AppError('Esta parcela já está totalmente paga.', 400);
  }
  // Empréstimo ainda pendente de liberação: o dinheiro nunca chegou ao
  // cliente, então não faz sentido registrar um "pagamento" de volta.
  if (parcelaExistente.emprestimo.status === 'EM_ANALISE') {
    throw new AppError(
      'Este empréstimo ainda está pendente de liberação. Anexe o comprovante antes de registrar pagamentos.',
      400,
    );
  }
  if (parcelaExistente.emprestimo.status === 'CANCELADO') {
    throw new AppError('Não é possível registrar pagamento em um empréstimo cancelado.', 400);
  }

  // Encargos em dia: o job de vencimentos só recalcula juros/multa a cada
  // 15 min, então logo depois do horário-limite (ou da meia-noite) a parcela
  // ainda pode estar gravada com o valor "sem juros". Sem este passo, um
  // pagamento registrado nessa janela era aceito pelo valor original e a
  // parcela virava PAGO, perdendo os juros de vez (o job ignora parcela PAGO).
  // Aqui aplicamos o mesmo cálculo do job, só para SUBIR o valor
  // desatualizado — nunca reduz o que já foi gravado.
  let valorAtualizadoVigente = Number(parcelaExistente.valorAtualizado);
  if (['ATIVO', 'ATRASADO'].includes(parcelaExistente.emprestimo.status)) {
    const encargos = calcularEncargosParcela({
      dataVencimento: parcelaExistente.dataVencimento,
      horaLimite: parcelaExistente.horaLimite,
      valorPrevisto: Number(parcelaExistente.valorPrevisto),
      valorPago: Number(parcelaExistente.valorPago),
      condicoes: {
        multaAtrasoPercentual: Number(parcelaExistente.emprestimo.multaAtrasoPercentual),
        jurosAtrasoDiaPercentual: Number(parcelaExistente.emprestimo.jurosAtrasoDiaPercentual),
        multaHoraAtrasoTipo: parcelaExistente.emprestimo.multaHoraAtrasoTipo,
        multaHoraAtrasoValor: Number(parcelaExistente.emprestimo.multaHoraAtrasoValor),
        multaHoraAtrasoLimiteVezes: parcelaExistente.emprestimo.multaHoraAtrasoLimiteVezes,
      },
    });

    if (encargos.valorAtualizado > valorAtualizadoVigente) {
      await prisma.parcela.updateMany({
        where: { id: parcelaExistente.id, status: { in: ['PENDENTE', 'PARCIAL', 'ATRASADO'] } },
        data: {
          horasAtraso: encargos.horasAtraso,
          diasAtraso: encargos.diasAtraso,
          jurosAtraso: encargos.jurosAtraso,
          valorAtualizado: encargos.valorAtualizado,
          ...(encargos.diasAtraso > 0 ? { status: 'ATRASADO' as const } : {}),
        },
      });
      valorAtualizadoVigente = encargos.valorAtualizado;
    }
  }

  // Trava de digitação: não deixa registrar um valor maior do que a parcela
  // realmente deve (ex: digitar 1000 por engano numa parcela de 50). Se um
  // dia existir a necessidade de pagar várias parcelas de uma vez, isso pede
  // uma tela dedicada de "pagamento em lote" — não vale abrir essa brecha
  // aqui só pra evitar essa validação.
  const saldoDevedorAtual = round2(valorAtualizadoVigente - Number(parcelaExistente.valorPago));
  if (dados.valorPago > saldoDevedorAtual) {
    throw new AppError(
      `Valor maior que o saldo devedor da parcela (${saldoDevedorAtual.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })}). Confira o valor digitado.`,
      400,
    );
  }

  const resultado = await prisma.$transaction(async (tx) => {
    // Passo 1: incremento atômico — o lock de linha do UPDATE é mantido até
    // o fim da transação, então uma segunda chamada concorrente só prossegue
    // depois que esta transação terminar, somando corretamente por cima.
    const parcelaComNovoValor = await tx.parcela.update({
      where: { id: dados.parcelaId },
      data: { valorPago: { increment: dados.valorPago } },
    });

    // Pagamento parcial de parcela já em atraso (1º dia+) continua ATRASADO:
    // é o status que inadimplência/dashboard/relatório da carteira usam para
    // cobrar o restante — como PARCIAL, o cliente sumia da cobrança.
    const novoStatus: 'PAGO' | 'PARCIAL' | 'ATRASADO' =
      Number(parcelaComNovoValor.valorPago) >= Number(parcelaComNovoValor.valorAtualizado)
        ? 'PAGO'
        : parcelaComNovoValor.diasAtraso > 0
          ? 'ATRASADO'
          : 'PARCIAL';

    const parcelaFinal = await tx.parcela.update({
      where: { id: dados.parcelaId },
      data: {
        status: novoStatus,
        dataPagamento: novoStatus === 'PAGO' ? dados.dataPagamento : parcelaComNovoValor.dataPagamento,
      },
    });

    const pagamento = await tx.pagamento.create({
      data: {
        parcelaId: dados.parcelaId,
        emprestimoId: parcelaExistente.emprestimoId,
        clienteId: parcelaExistente.emprestimo.clienteId,
        valorPago: dados.valorPago,
        dataPagamento: dados.dataPagamento,
        formaPagamento: dados.formaPagamento,
        observacao: dados.observacao,
        registradoPorId: req.usuario!.sub,
      },
    });

    // Comprovante de pagamento é opcional (nem sempre o cliente paga com o
    // Pix dele — às vezes é a mãe ou outra pessoa — mas quando tem algo pra
    // anexar como prova, fica registrado aqui).
    if (req.file) {
      await tx.documento.create({
        data: {
          clienteId: parcelaExistente.emprestimo.clienteId,
          emprestimoId: parcelaExistente.emprestimoId,
          pagamentoId: pagamento.id,
          tipo: 'COMPROVANTE_PAGAMENTO',
          nomeOriginal: req.file.originalname,
          nomeArquivo: req.file.filename,
          caminhoArquivo: req.file.path,
          mimeType: req.file.mimetype,
          tamanhoBytes: req.file.size,
          enviadoPorId: req.usuario?.sub,
        },
      });
    }

    // Marca notificacoes pendentes dessa parcela como lidas (pagamento ja foi conferido)
    await tx.notificacao.updateMany({
      where: { parcelaId: dados.parcelaId, lida: false },
      data: { lida: true },
    });

    // Se todas as parcelas do emprestimo estiverem pagas, quita o emprestimo
    const parcelasRestantes = await tx.parcela.count({
      where: {
        emprestimoId: parcelaExistente.emprestimoId,
        status: { notIn: ['PAGO', 'CANCELADO'] },
      },
    });

    if (parcelasRestantes === 0) {
      await tx.emprestimo.update({
        where: { id: parcelaExistente.emprestimoId },
        data: { status: 'QUITADO' },
      });
    } else {
      // Pagou o atraso: empréstimo volta a ATIVO na hora (ou vira ATRASADO,
      // se esta parcela entrou em atraso agora), sem esperar o job.
      await sincronizarStatusEmprestimos(tx, [parcelaExistente.emprestimoId]);
    }

    return { parcela: parcelaFinal, pagamentoId: pagamento.id };
  });

  // Pagamento pode ter quitado o empréstimo (conta pra classificação "bom")
  // ou só reduzido o saldo de uma parcela que já tinha ficado marcada como
  // atrasada (o que já bastava pra "ruim") — recalcula pra manter em dia.
  await recalcularClassificacaoCliente(parcelaExistente.emprestimo.clienteId);

  await criarNotificacao({
    tipo: 'PAGAMENTO_REGISTRADO',
    clienteId: parcelaExistente.emprestimo.clienteId,
    emprestimoId: parcelaExistente.emprestimoId,
    parcelaId: dados.parcelaId,
    mensagem: mensagemPagamentoRegistrado(parcelaExistente.emprestimo.cliente?.nomeCompleto ?? 'Cliente'),
  });

  await registrarLog({
    usuarioId: req.usuario.sub,
    acao: 'REGISTER_PAGAMENTO',
    entidade: 'Parcela',
    entidadeId: dados.parcelaId,
    detalhes: { valorPago: dados.valorPago, formaPagamento: dados.formaPagamento },
  });

  const pagamentoCompleto = await prisma.pagamento.findUnique({
    where: { id: resultado.pagamentoId },
    include: {
      registradoPor: { select: { id: true, nome: true } },
      documentos: true,
    },
  });

  res.status(201).json({ parcela: resultado.parcela, pagamento: pagamentoCompleto });
}

export async function listarHistoricoPagamentos(req: Request, res: Response) {
  const { clienteId, emprestimoId, parcelaId, dataInicio, dataFim } = req.query;

  const where: Record<string, unknown> = {};
  if (clienteId) where.clienteId = String(clienteId);
  if (emprestimoId) where.emprestimoId = String(emprestimoId);
  if (parcelaId) where.parcelaId = String(parcelaId);
  if (dataInicio || dataFim) {
    where.dataPagamento = {
      ...(dataInicio ? { gte: new Date(String(dataInicio)) } : {}),
      ...(dataFim ? { lte: new Date(String(dataFim)) } : {}),
    };
  }

  // Operador só vê pagamentos de clientes da própria carteira; admin vê
  // tudo (ou filtra por ?carteiraId=). Ver escopoCarteira.ts.
  const escopo = escopoCarteiraCliente(req);
  if (Object.keys(escopo).length > 0) {
    where.cliente = escopo;
  }

  const pagamentos = await prisma.pagamento.findMany({
    where,
    include: {
      cliente: { select: { id: true, nomeCompleto: true } },
      parcela: { select: { id: true, numero: true } },
      registradoPor: { select: { id: true, nome: true } },
    },
    orderBy: { dataPagamento: 'desc' },
  });

  res.json(pagamentos);
}
