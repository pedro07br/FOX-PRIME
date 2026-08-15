import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';

/**
 * Carteiras: cada uma agrupa um conjunto de clientes (e, por consequência,
 * os empréstimos deles). Um usuário OPERADOR fica ligado a uma carteira
 * (Usuario.carteiraId) e só vê/cadastra dentro dela — só ADMIN gerencia e
 * enxerga a lista completa de carteiras (ver escopoCarteira.ts).
 */
const carteiraSchema = z.object({
  nome: z.string().min(2),
  descricao: z.string().optional(),
  ativo: z.boolean().default(true),
});

export async function listarCarteiras(req: Request, res: Response) {
  const apenasAtivas = req.query.ativas === 'true';

  const carteiras = await prisma.carteira.findMany({
    where: apenasAtivas ? { ativo: true } : undefined,
    orderBy: { nome: 'asc' },
    include: {
      _count: { select: { clientes: true, usuarios: true } },
    },
  });

  res.json(carteiras);
}

export async function obterCarteira(req: Request, res: Response) {
  const carteira = await prisma.carteira.findUnique({
    where: { id: req.params.id },
    include: {
      usuarios: { select: { id: true, nome: true, ativo: true } },
      _count: { select: { clientes: true } },
    },
  });
  if (!carteira) throw new NotFoundError('Carteira');
  res.json(carteira);
}

export async function criarCarteira(req: Request, res: Response) {
  const dados = carteiraSchema.parse(req.body);

  const carteira = await prisma.carteira.create({ data: dados });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_CARTEIRA',
    entidade: 'Carteira',
    entidadeId: carteira.id,
  });

  res.status(201).json(carteira);
}

export async function atualizarCarteira(req: Request, res: Response) {
  const dados = carteiraSchema.partial().parse(req.body);

  const existente = await prisma.carteira.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Carteira');

  const carteira = await prisma.carteira.update({
    where: { id: req.params.id },
    data: dados,
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_CARTEIRA',
    entidade: 'Carteira',
    entidadeId: carteira.id,
  });

  res.json(carteira);
}

export async function removerCarteira(req: Request, res: Response) {
  const existente = await prisma.carteira.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Carteira');

  const [clientesNaCarteira, usuariosNaCarteira] = await Promise.all([
    prisma.cliente.count({ where: { carteiraId: req.params.id } }),
    prisma.usuario.count({ where: { carteiraId: req.params.id } }),
  ]);

  // Carteira com cliente ou usuário vinculado não é apagada (perderia a
  // referência de onde esses registros ficam) — só desativada, some das
  // opções de atribuição de carteira nova, mas o que já existe continua.
  if (clientesNaCarteira > 0 || usuariosNaCarteira > 0) {
    const carteira = await prisma.carteira.update({
      where: { id: req.params.id },
      data: { ativo: false },
    });

    await registrarLog({
      usuarioId: req.usuario?.sub,
      acao: 'DESATIVAR_CARTEIRA',
      entidade: 'Carteira',
      entidadeId: carteira.id,
      detalhes: { clientesNaCarteira, usuariosNaCarteira },
    });

    res.json({ ...carteira, mensagem: 'Carteira em uso: apenas desativada, não removida.' });
    return;
  }

  await prisma.carteira.delete({ where: { id: req.params.id } });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'DELETE_CARTEIRA',
    entidade: 'Carteira',
    entidadeId: req.params.id,
  });

  res.status(204).send();
}
