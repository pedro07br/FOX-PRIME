import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { descriptografarCliente } from '../services/clienteCripto.service';

export async function listarParcelas(req: Request, res: Response) {
  const { status, emprestimoId, clienteId } = req.query;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (emprestimoId) where.emprestimoId = emprestimoId;
  if (clienteId) where.emprestimo = { clienteId: String(clienteId) };

  const parcelas = await prisma.parcela.findMany({
    where,
    include: {
      emprestimo: { include: { cliente: { select: { id: true, nomeCompleto: true, cpf: true } } } },
    },
    orderBy: { dataVencimento: 'asc' },
  });

  const parcelasDecifradas = parcelas.map((p) => ({
    ...p,
    emprestimo: { ...p.emprestimo, cliente: descriptografarCliente(p.emprestimo.cliente) },
  }));

  res.json(parcelasDecifradas);
}

export async function listarParcelasAtrasadas(_req: Request, res: Response) {
  const parcelas = await prisma.parcela.findMany({
    where: { status: 'ATRASADO' },
    include: {
      emprestimo: {
        include: { cliente: { select: { id: true, nomeCompleto: true, cpf: true, telefone: true } } },
      },
      pagamentos: { orderBy: { dataPagamento: 'desc' }, take: 5 },
    },
    orderBy: { dataVencimento: 'asc' },
  });

  const parcelasDecifradas = parcelas.map((p) => ({
    ...p,
    emprestimo: { ...p.emprestimo, cliente: descriptografarCliente(p.emprestimo.cliente) },
  }));

  res.json(parcelasDecifradas);
}

export async function obterParcela(req: Request, res: Response) {
  const parcela = await prisma.parcela.findUnique({
    where: { id: req.params.id },
    include: {
      emprestimo: { include: { cliente: true } },
      pagamentos: { orderBy: { dataPagamento: 'desc' } },
    },
  });

  if (!parcela) throw new NotFoundError('Parcela');

  res.json({
    ...parcela,
    emprestimo: { ...parcela.emprestimo, cliente: descriptografarCliente(parcela.emprestimo.cliente) },
  });
}

/**
 * PAGO e PARCIAL ficam de fora do enum de propósito: esses status só podem
 * ser atingidos pelo fluxo dedicado de pagamento (`POST /pagamentos`), que
 * cria o registro de Pagamento, atualiza valorPago, recalcula a
 * classificação do cliente e grava log de auditoria. Se essa rota aceitasse
 * `status: 'PAGO'` diretamente, daria pra "quitar" uma parcela sem deixar
 * nenhum rastro — um buraco de integridade financeira.
 */
const atualizarSchema = z.object({
  observacoes: z.string().optional(),
  status: z.enum(['PENDENTE', 'ATRASADO', 'CANCELADO']).optional(),
});

export async function atualizarParcela(req: Request, res: Response) {
  const dados = atualizarSchema.parse(req.body);

  const parcela = await prisma.parcela.findUnique({ where: { id: req.params.id } });
  if (!parcela) throw new NotFoundError('Parcela');

  // Uma parcela que já recebeu pagamento (total ou parcial) não pode voltar
  // a "pendente" — isso apagaria o rastro de que houve dinheiro recebido.
  if (dados.status === 'PENDENTE' && Number(parcela.valorPago) > 0) {
    throw new AppError(
      'Não é possível reverter para pendente uma parcela que já teve pagamento registrado.',
      400,
    );
  }

  const atualizada = await prisma.parcela.update({
    where: { id: req.params.id },
    data: dados,
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_PARCELA',
    entidade: 'Parcela',
    entidadeId: atualizada.id,
    detalhes: { statusAnterior: parcela.status, statusNovo: atualizada.status, camposAlterados: Object.keys(dados) },
  });

  res.json(atualizada);
}
