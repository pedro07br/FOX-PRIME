import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { criptografar, descriptografar, hashParaBusca, normalizarEmail } from '../utils/crypto';

const usuarioSchema = z.object({
  nome: z.string().min(2),
  email: z.string().email(),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
  role: z.enum(['ADMIN', 'OPERADOR']).default('OPERADOR'),
});

function descriptografarUsuario<T extends { email: string }>(usuario: T) {
  return { ...usuario, email: descriptografar(usuario.email) };
}

export async function listarUsuarios(_req: Request, res: Response) {
  const usuarios = await prisma.usuario.findMany({
    select: { id: true, nome: true, email: true, role: true, ativo: true, createdAt: true },
    orderBy: { nome: 'asc' },
  });
  res.json(usuarios.map(descriptografarUsuario));
}

export async function criarUsuario(req: Request, res: Response) {
  const dados = usuarioSchema.parse(req.body);

  const senhaHash = await bcrypt.hash(dados.senha, 10);
  const emailNormalizado = normalizarEmail(dados.email);

  const usuario = await prisma.usuario.create({
    data: {
      nome: dados.nome,
      email: criptografar(dados.email) as string,
      emailHash: hashParaBusca(emailNormalizado),
      senhaHash,
      role: dados.role,
    },
    select: { id: true, nome: true, email: true, role: true, ativo: true },
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_USUARIO',
    entidade: 'Usuario',
    entidadeId: usuario.id,
  });

  res.status(201).json(descriptografarUsuario(usuario));
}

const atualizarSchema = z.object({
  nome: z.string().min(2).optional(),
  role: z.enum(['ADMIN', 'OPERADOR']).optional(),
  ativo: z.boolean().optional(),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.').optional(),
});

/**
 * Impede que o último ADMIN ativo do sistema seja rebaixado ou desativado
 * (inclusive por si mesmo) — sem isso seria possível todo mundo ficar
 * trancado pra fora do sistema, sem nenhum usuário com permissão pra
 * reverter (e sem acesso direto ao banco, ninguém recupera o acesso).
 */
async function verificarNaoRemoveUltimoAdmin(
  usuarioAlvo: { id: string; role: string; ativo: boolean },
  dados: { role?: 'ADMIN' | 'OPERADOR'; ativo?: boolean },
) {
  const eraAdminAtivo = usuarioAlvo.role === 'ADMIN' && usuarioAlvo.ativo;
  if (!eraAdminAtivo) return;

  const vaiDeixarDeSerAdminAtivo = (dados.role !== undefined && dados.role !== 'ADMIN') || dados.ativo === false;
  if (!vaiDeixarDeSerAdminAtivo) return;

  const outrosAdminsAtivos = await prisma.usuario.count({
    where: { role: 'ADMIN', ativo: true, id: { not: usuarioAlvo.id } },
  });

  if (outrosAdminsAtivos === 0) {
    throw new AppError('Não é possível remover ou desativar o último administrador ativo do sistema.', 400);
  }
}

export async function atualizarUsuario(req: Request, res: Response) {
  const dados = atualizarSchema.parse(req.body);

  const usuarioExistente = await prisma.usuario.findUnique({ where: { id: req.params.id } });
  if (!usuarioExistente) throw new NotFoundError('Usuário');

  await verificarNaoRemoveUltimoAdmin(usuarioExistente, dados);

  const senhaHash = dados.senha ? await bcrypt.hash(dados.senha, 10) : undefined;

  const usuario = await prisma.usuario.update({
    where: { id: req.params.id },
    data: {
      nome: dados.nome,
      role: dados.role,
      ativo: dados.ativo,
      senhaHash,
    },
    select: { id: true, nome: true, email: true, role: true, ativo: true },
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_USUARIO',
    entidade: 'Usuario',
    entidadeId: usuario.id,
  });

  res.json(descriptografarUsuario(usuario));
}
