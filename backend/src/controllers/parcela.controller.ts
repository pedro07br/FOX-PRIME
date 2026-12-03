import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { descriptografarCliente } from '../services/clienteCripto.service';
import { recalcularClassificacaoCliente } from '../services/classificacaoCliente.service';
import { dentroDaCarteira, escopoCarteiraCliente } from '../utils/escopoCarteira';

export async function listarParcelas(req: Request, res: Response) {
  const { status, emprestimoId, clienteId } = req.query;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (emprestimoId) where.emprestimoId = emprestimoId;

  // Operador só vê parcelas de clientes da própria carteira; admin vê tudo
  // (ou filtra por ?carteiraId=). Ver escopoCarteira.ts.
  // Importante: escopo filtra Cliente.carteiraId, e Parcela.emprestimo não
  // tem carteiraId próprio — por isso vai aninhado em "cliente", não solto
  // junto de clienteId (que aí sim é campo direto de Emprestimo).
  const escopo = escopoCarteiraCliente(req);
  const filtroEmprestimo: Record<string, unknown> = {
    ...(clienteId ? { clienteId: String(clienteId) } : {}),
    ...(Object.keys(escopo).length > 0 ? { cliente: escopo } : {}),
  };
  if (Object.keys(filtroEmprestimo).length > 0) {
    where.emprestimo = filtroEmprestimo;
  }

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

export async function listarParcelasAtrasadas(req: Request, res: Response) {
  const escopo = escopoCarteiraCliente(req);

  const parcelas = await prisma.parcela.findMany({
    where: { status: 'ATRASADO', ...(Object.keys(escopo).length > 0 ? { emprestimo: { cliente: escopo } } : {}) },
    include: {
      emprestimo: {
        include: { cliente: { select: { id: true, nomeCompleto: true, cpf: true, telefone: true, dadosAlteradosEm: true } } },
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
  if (!dentroDaCarteira(req, parcela.emprestimo.cliente.carteiraId)) throw new NotFoundError('Parcela');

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

  const parcela = await prisma.parcela.findUnique({
    where: { id: req.params.id },
    include: { emprestimo: { select: { clienteId: true } } },
  });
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

  // Cancelar (ou qualquer outra mudança manual de status) pode mudar se essa
  // parcela ainda conta para a regra "RUIM" (que ignora parcela cancelada —
  // ver classificacaoCliente.service.ts). Sem isso, cancelar a única parcela
  // que tinha 3+ dias de atraso deixava o cliente preso em "ruim" mesmo
  // depois de cancelada.
  if (dados.status && dados.status !== parcela.status) {
    await recalcularClassificacaoCliente(parcela.emprestimo.clienteId);
  }

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_PARCELA',
    entidade: 'Parcela',
    entidadeId: atualizada.id,
    detalhes: { statusAnterior: parcela.status, statusNovo: atualizada.status, camposAlterados: Object.keys(dados) },
  });

  res.json(atualizada);
}
