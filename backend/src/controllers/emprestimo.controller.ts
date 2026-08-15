import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { calcularValorTotalEmprestimo, gerarCronogramaParcelas } from '../services/calculo.service';
import { descriptografarCliente, hashParaBuscaDigitos } from '../services/clienteCripto.service';
import { recalcularClassificacaoCliente } from '../services/classificacaoCliente.service';
import { apenasDigitos } from '../utils/crypto';

/**
 * Todo empréstimo segue um pacote — é o pacote que define valor, juros,
 * quantidade de parcelas, tipo de contrato e horário-limite (ver
 * criarEmprestimo abaixo, que busca esses valores no servidor a partir do
 * pacoteId; nada disso é aceito vindo do corpo da requisição). O que resta
 * ser preenchido por empréstimo é só o que realmente varia de caso a caso:
 * quem é o cliente, quando foi contratado, quando vence a primeira parcela,
 * como o dinheiro foi/será enviado, e observações.
 */
const emprestimoSchema = z
  .object({
    clienteId: z.string().min(1, 'Selecione um cliente.'),
    pacoteId: z.string().min(1, 'Selecione um pacote.'),
    dataContratacao: z.coerce.date(),
    primeiroVencimento: z.coerce.date(),
    formaPagamento: z
      .enum(['DINHEIRO', 'PIX', 'TRANSFERENCIA', 'BOLETO', 'CARTAO', 'OUTRO'])
      .default('PIX'),
    observacoes: z.string().optional(),
  })
  .refine((dados) => dados.primeiroVencimento >= dados.dataContratacao, {
    message: 'O primeiro vencimento não pode ser antes da data de contratação.',
    path: ['primeiroVencimento'],
  });

export async function listarEmprestimos(req: Request, res: Response) {
  const { status, clienteId, busca } = req.query;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (clienteId) where.clienteId = clienteId;
  if (busca) {
    const condicoes: Record<string, unknown>[] = [{ cliente: { nomeCompleto: { contains: String(busca) } } }];

    // CPF é cifrado: só dá pra buscar por valor EXATO (via hash), não por trecho.
    const digitos = apenasDigitos(String(busca));
    if (digitos.length >= 8) {
      condicoes.push({ cliente: { cpfHash: hashParaBuscaDigitos(digitos) } });
    }

    where.OR = condicoes;
  }

  const emprestimos = await prisma.emprestimo.findMany({
    where,
    include: {
      cliente: { select: { id: true, nomeCompleto: true, cpf: true } },
      pacote: { select: { id: true, nome: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const emprestimosDecifrados = emprestimos.map((emp) => ({
    ...emp,
    cliente: { ...emp.cliente, cpf: descriptografarCliente(emp.cliente).cpf },
  }));

  res.json(emprestimosDecifrados);
}

export async function obterEmprestimo(req: Request, res: Response) {
  const emprestimo = await prisma.emprestimo.findUnique({
    where: { id: req.params.id },
    include: {
      cliente: true,
      pacote: true,
      parcelas: { orderBy: { numero: 'asc' } },
      pagamentos: { orderBy: { dataPagamento: 'desc' } },
      documentos: { orderBy: { createdAt: 'desc' } },
    },
  });

  if (!emprestimo) throw new NotFoundError('Empréstimo');

  res.json({ ...emprestimo, cliente: descriptografarCliente(emprestimo.cliente) });
}

export async function criarEmprestimo(req: Request, res: Response) {
  const dados = emprestimoSchema.parse(req.body);

  const cliente = await prisma.cliente.findUnique({ where: { id: dados.clienteId } });
  if (!cliente) throw new NotFoundError('Cliente');

  const pacote = await prisma.pacoteEmprestimo.findUnique({ where: { id: dados.pacoteId } });
  if (!pacote) throw new NotFoundError('Pacote de empréstimo');
  if (!pacote.ativo) {
    throw new AppError('Este pacote está inativo e não pode ser usado em novos empréstimos.', 400);
  }

  const valorPrincipal = Number(pacote.valorPrincipal);
  const taxaJuros = Number(pacote.taxaJuros);

  const { valorTotal, valorParcela } = calcularValorTotalEmprestimo({
    valorLiberado: valorPrincipal,
    taxaJuros,
    tipoJuros: pacote.tipoJuros,
    quantidadeParcelas: pacote.quantidadeParcelas,
  });

  const cronograma = gerarCronogramaParcelas({
    quantidadeParcelas: pacote.quantidadeParcelas,
    valorParcela,
    valorTotal,
    primeiroVencimento: dados.primeiroVencimento,
    horaLimite: pacote.horaLimitePagamento,
    tipoContrato: pacote.tipoContrato,
  });

  const emprestimo = await prisma.$transaction(async (tx) => {
    const novoEmprestimo = await tx.emprestimo.create({
      data: {
        clienteId: dados.clienteId,
        pacoteId: pacote.id,
        valorSolicitado: valorPrincipal,
        valorLiberado: valorPrincipal,
        taxaJuros,
        tipoJuros: pacote.tipoJuros,
        tipoContrato: pacote.tipoContrato,
        quantidadeParcelas: pacote.quantidadeParcelas,
        valorParcela,
        valorTotal,
        dataContratacao: dados.dataContratacao,
        dataLiberacao: null,
        primeiroVencimento: dados.primeiroVencimento,
        horaLimitePagamento: pacote.horaLimitePagamento,
        multaAtrasoPercentual: pacote.multaAtrasoPercentual,
        jurosAtrasoDiaPercentual: pacote.jurosAtrasoDiaPercentual,
        formaPagamento: dados.formaPagamento,
        observacoes: dados.observacoes,
        criadoPorId: req.usuario?.sub,
        // Nasce pendente de liberação — só passa a ATIVO quando alguém
        // anexar o comprovante de pagamento (POST /emprestimos/:id/comprovante).
        status: 'EM_ANALISE',
      },
    });

    await tx.parcela.createMany({
      data: cronograma.map((p) => ({
        emprestimoId: novoEmprestimo.id,
        numero: p.numero,
        dataVencimento: p.dataVencimento,
        horaLimite: p.horaLimite,
        valorPrevisto: p.valorPrevisto,
        valorAtualizado: p.valorAtualizado,
      })),
    });

    return novoEmprestimo;
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_EMPRESTIMO',
    entidade: 'Emprestimo',
    entidadeId: emprestimo.id,
    detalhes: { pacoteId: pacote.id, valorTotal, valorParcela, quantidadeParcelas: pacote.quantidadeParcelas },
  });

  const emprestimoCompleto = await prisma.emprestimo.findUnique({
    where: { id: emprestimo.id },
    include: { parcelas: { orderBy: { numero: 'asc' } }, cliente: true, pacote: true },
  });

  res.status(201).json(
    emprestimoCompleto && { ...emprestimoCompleto, cliente: descriptografarCliente(emprestimoCompleto.cliente) },
  );
}

/**
 * Anexa o comprovante de que o valor do empréstimo foi enviado ao cliente
 * (print ou PDF do Pix/transferência/etc) e, com isso, ativa o empréstimo —
 * é o único jeito de um empréstimo sair de "pendente de liberação" (
 * EM_ANALISE) para ATIVO. Pode ser chamado tanto logo após a criação
 * (quando o valor já foi enviado na hora) quanto bem depois, a partir da
 * tela de Liberação.
 */
export async function anexarComprovanteLiberacao(req: Request, res: Response) {
  const emprestimo = await prisma.emprestimo.findUnique({ where: { id: req.params.id } });
  if (!emprestimo) throw new NotFoundError('Empréstimo');

  if (!req.file) throw new AppError('Nenhum arquivo enviado.', 400);

  if (emprestimo.status === 'CANCELADO') {
    throw new AppError('Não é possível anexar comprovante a um empréstimo cancelado.', 400);
  }

  // Só mexe no status se ele ainda estiver pendente de liberação. Se o
  // empréstimo já está ATIVO, ATRASADO ou QUITADO, anexar um comprovante
  // (ex: uma segunda via) não deve "resetar" esse estado de volta pra
  // ATIVO — em especial não faria sentido apagar um ATRASADO sem que
  // nenhum pagamento de verdade tenha sido registrado.
  const vaiAtivar = emprestimo.status === 'EM_ANALISE';

  const documento = await prisma.$transaction(async (tx) => {
    const novoDocumento = await tx.documento.create({
      data: {
        clienteId: emprestimo.clienteId,
        emprestimoId: emprestimo.id,
        tipo: 'COMPROVANTE_LIBERACAO',
        nomeOriginal: req.file!.originalname,
        nomeArquivo: req.file!.filename,
        caminhoArquivo: req.file!.path,
        mimeType: req.file!.mimetype,
        tamanhoBytes: req.file!.size,
        enviadoPorId: req.usuario?.sub,
      },
    });

    if (vaiAtivar) {
      await tx.emprestimo.update({
        where: { id: emprestimo.id },
        data: { status: 'ATIVO', dataLiberacao: new Date() },
      });
    }

    return novoDocumento;
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'ANEXAR_COMPROVANTE_LIBERACAO',
    entidade: 'Emprestimo',
    entidadeId: emprestimo.id,
    detalhes: { documentoId: documento.id, statusAnterior: emprestimo.status },
  });

  const atualizado = await prisma.emprestimo.findUnique({
    where: { id: emprestimo.id },
    include: {
      cliente: true,
      pacote: true,
      parcelas: { orderBy: { numero: 'asc' } },
      documentos: { orderBy: { createdAt: 'desc' } },
    },
  });

  res.status(201).json(atualizado && { ...atualizado, cliente: descriptografarCliente(atualizado.cliente) });
}

const statusSchema = z.object({
  status: z.enum(['EM_ANALISE', 'ATIVO', 'QUITADO', 'ATRASADO', 'CANCELADO']),
});

export async function atualizarStatusEmprestimo(req: Request, res: Response) {
  const { status } = statusSchema.parse(req.body);

  const emprestimo = await prisma.emprestimo.findUnique({ where: { id: req.params.id } });
  if (!emprestimo) throw new NotFoundError('Empréstimo');

  // ATIVO só pode ser alcançado através do anexo do comprovante de liberação
  // (POST /emprestimos/:id/comprovante) — bloqueado aqui pra não abrir um
  // atalho que "ativa" um empréstimo sem comprovante nenhum anexado.
  if (status === 'ATIVO' && emprestimo.status !== 'ATIVO') {
    const temComprovante = await prisma.documento.findFirst({
      where: { emprestimoId: emprestimo.id, tipo: 'COMPROVANTE_LIBERACAO' },
      select: { id: true },
    });
    if (!temComprovante) {
      throw new AppError(
        'Não é possível ativar um empréstimo sem o comprovante de liberação. Anexe o comprovante na página do empréstimo.',
        400,
      );
    }
  }

  const atualizado = await prisma.emprestimo.update({
    where: { id: req.params.id },
    data: { status },
  });

  // Mudança manual de status (ex: admin marca como QUITADO ou CANCELADO)
  // também pode afetar a classificação bom/ruim do cliente.
  await recalcularClassificacaoCliente(atualizado.clienteId);

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_STATUS_EMPRESTIMO',
    entidade: 'Emprestimo',
    entidadeId: atualizado.id,
    detalhes: { statusAnterior: emprestimo.status, statusNovo: status },
  });

  res.json(atualizado);
}
