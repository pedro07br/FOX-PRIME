import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { criptografar, descriptografar, hashParaBusca, normalizarEmail } from '../utils/crypto';
import { garantirCarteiraAtiva } from '../services/carteira.service';
import { exigeCarteira, ROLES, restritoACarteira, type Role } from '../utils/papeis';

const roleSchema = z.enum(ROLES as [Role, ...Role[]]);

// Operador e vendedor só enxergam a própria carteira: sem uma, não veem nada
// e não conseguem cadastrar cliente. Por isso a carteira é obrigatória pros dois.
function mensagemSemCarteira(role: Role) {
  return role === 'VENDEDOR'
    ? 'Todo vendedor precisa estar ligado a uma carteira. Escolha a carteira dele.'
    : 'Todo operador precisa estar ligado a uma carteira. Escolha a carteira dele.';
}

const usuarioSchema = z.object({
  nome: z.string().min(2),
  email: z.string().email(),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.'),
  role: roleSchema.default('OPERADOR'),
  // Só tem efeito para OPERADOR e VENDEDOR (obrigatória pros dois) — ver
  // Usuario.carteiraId no schema e o tratamento abaixo (ADMIN e LIBERACAO
  // nunca gravam carteira, mesmo se vier no corpo — ambos enxergam todas).
  carteiraId: z.string().nullable().optional(),
});

function descriptografarUsuario<T extends { email: string }>(usuario: T) {
  return { ...usuario, email: descriptografar(usuario.email) };
}

const SELECT_USUARIO = {
  id: true,
  nome: true,
  email: true,
  role: true,
  ativo: true,
  createdAt: true,
  carteiraId: true,
  carteira: { select: { id: true, nome: true } },
} as const;

export async function listarUsuarios(_req: Request, res: Response) {
  const usuarios = await prisma.usuario.findMany({
    select: SELECT_USUARIO,
    orderBy: { nome: 'asc' },
  });
  res.json(usuarios.map(descriptografarUsuario));
}

export async function criarUsuario(req: Request, res: Response) {
  const dados = usuarioSchema.parse(req.body);

  if (exigeCarteira(dados.role) && !dados.carteiraId) {
    throw new AppError(mensagemSemCarteira(dados.role), 400);
  }
  if (restritoACarteira(dados.role)) await garantirCarteiraAtiva(dados.carteiraId);

  const senhaHash = await bcrypt.hash(dados.senha, 12);
  const emailNormalizado = normalizarEmail(dados.email);

  const usuario = await prisma.usuario.create({
    data: {
      nome: dados.nome,
      email: criptografar(dados.email) as string,
      emailHash: hashParaBusca(emailNormalizado),
      senhaHash,
      role: dados.role,
      carteiraId: restritoACarteira(dados.role) ? (dados.carteiraId ?? null) : null,
    },
    select: SELECT_USUARIO,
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
  role: roleSchema.optional(),
  ativo: z.boolean().optional(),
  senha: z.string().min(8, 'A senha deve ter pelo menos 8 caracteres.').optional(),
  carteiraId: z.string().nullable().optional(),
});

/**
 * Impede que o último ADMIN ativo do sistema seja rebaixado ou desativado
 * (inclusive por si mesmo) — sem isso seria possível todo mundo ficar
 * trancado pra fora do sistema, sem nenhum usuário com permissão pra
 * reverter (e sem acesso direto ao banco, ninguém recupera o acesso).
 */
async function verificarNaoRemoveUltimoAdmin(
  usuarioAlvo: { id: string; role: string; ativo: boolean },
  dados: { role?: Role; ativo?: boolean },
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

  // Operador/vendedor sem carteira não enxergaria nada nem conseguiria
  // cadastrar cliente — bloqueia tanto virar um deles sem carteira quanto
  // tirar a carteira de quem já é.
  const roleFinal = dados.role ?? usuarioExistente.role;
  const carteiraFinal = dados.carteiraId !== undefined ? dados.carteiraId : usuarioExistente.carteiraId;
  // (Desativar um usuário antigo que ficou sem carteira continua permitido.)
  if (exigeCarteira(roleFinal) && !carteiraFinal && dados.ativo !== false) {
    throw new AppError(mensagemSemCarteira(roleFinal), 400);
  }
  // Só valida quando a carteira muda de fato (quem já está numa carteira
  // desativada continua podendo ter o nome/senha alterados).
  if (restritoACarteira(roleFinal) && dados.carteiraId && dados.carteiraId !== usuarioExistente.carteiraId) {
    await garantirCarteiraAtiva(dados.carteiraId);
  }

  const senhaHash = dados.senha ? await bcrypt.hash(dados.senha, 12) : undefined;

  const usuario = await prisma.usuario.update({
    where: { id: req.params.id },
    data: {
      nome: dados.nome,
      role: dados.role,
      ativo: dados.ativo,
      senhaHash,
      // ADMIN e LIBERACAO nunca ficam com carteiraId gravado (vale pro cargo
      // FINAL: antes, editar um ADMIN/LIBERACAO mandando só carteiraId, sem
      // mudar o cargo, gravava a carteira). OPERADOR/VENDEDOR só grava se
      // vier no corpo — sem isso, `undefined` faz o Prisma simplesmente não
      // tocar a coluna, mantendo a carteira atual.
      carteiraId: !restritoACarteira(roleFinal) ? null : dados.carteiraId,
    },
    select: SELECT_USUARIO,
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_USUARIO',
    entidade: 'Usuario',
    entidadeId: usuario.id,
  });

  res.json(descriptografarUsuario(usuario));
}
