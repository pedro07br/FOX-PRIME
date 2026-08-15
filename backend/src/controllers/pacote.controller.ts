import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';

/**
 * Pacotes de empréstimo: modelos pré-definidos (ex: "R$500 — 10x diário")
 * seguindo as políticas da empresa. Todo empréstimo novo referencia um
 * pacote — é o pacote que define valor, juros, quantidade de parcelas, tipo
 * de contrato e horário-limite; o cadastro de empréstimo não aceita mais
 * esses valores digitados livremente (ver emprestimo.controller.ts).
 */
const pacoteSchema = z.object({
  nome: z.string().min(2),
  descricao: z.string().optional(),
  valorPrincipal: z.coerce.number().positive(),
  taxaJuros: z.coerce.number().min(0),
  tipoJuros: z.enum(['SIMPLES', 'COMPOSTO']).default('SIMPLES'),
  quantidadeParcelas: z.coerce.number().int().positive().max(999),
  tipoContrato: z.enum(['MENSAL', 'DIARIO']).default('MENSAL'),
  horaLimitePagamento: z.string().regex(/^\d{2}:\d{2}$/).default('18:00'),
  multaAtrasoPercentual: z.coerce.number().min(0).default(2),
  jurosAtrasoDiaPercentual: z.coerce.number().min(0).default(0.033),
  ativo: z.boolean().default(true),
});

export async function listarPacotes(req: Request, res: Response) {
  const apenasAtivos = req.query.ativos === 'true';

  const pacotes = await prisma.pacoteEmprestimo.findMany({
    where: apenasAtivos ? { ativo: true } : undefined,
    orderBy: { nome: 'asc' },
  });

  res.json(pacotes);
}

export async function obterPacote(req: Request, res: Response) {
  const pacote = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!pacote) throw new NotFoundError('Pacote de empréstimo');
  res.json(pacote);
}

export async function criarPacote(req: Request, res: Response) {
  const dados = pacoteSchema.parse(req.body);

  const pacote = await prisma.pacoteEmprestimo.create({ data: dados });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: pacote.id,
  });

  res.status(201).json(pacote);
}

export async function atualizarPacote(req: Request, res: Response) {
  const dados = pacoteSchema.partial().parse(req.body);

  const existente = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Pacote de empréstimo');

  const pacote = await prisma.pacoteEmprestimo.update({
    where: { id: req.params.id },
    data: dados,
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: pacote.id,
  });

  res.json(pacote);
}

export async function removerPacote(req: Request, res: Response) {
  const existente = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Pacote de empréstimo');

  // Se o pacote já foi usado em algum empréstimo, não apaga (manteria o
  // histórico consistente) — só desativa, e ele some das listagens de
  // pacotes ativos usadas no formulário de novo empréstimo.
  const emUso = await prisma.emprestimo.count({ where: { pacoteId: req.params.id } });
  if (emUso > 0) {
    const pacote = await prisma.pacoteEmprestimo.update({
      where: { id: req.params.id },
      data: { ativo: false },
    });

    await registrarLog({
      usuarioId: req.usuario?.sub,
      acao: 'DESATIVAR_PACOTE',
      entidade: 'PacoteEmprestimo',
      entidadeId: pacote.id,
      detalhes: { motivo: 'em uso por empréstimos existentes' },
    });

    res.json({ ...pacote, mensagem: 'Pacote já usado em empréstimos: apenas desativado, não removido.' });
    return;
  }

  await prisma.pacoteEmprestimo.delete({ where: { id: req.params.id } });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'DELETE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: req.params.id,
  });

  res.status(204).send();
}
