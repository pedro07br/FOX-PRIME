import bcrypt from 'bcryptjs';
import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, UnauthorizedError } from '../utils/errors';
import { assinarToken } from '../utils/jwt';
import { descriptografar, hashParaBusca, normalizarEmail } from '../utils/crypto';

const loginSchema = z.object({
  email: z.string().email(),
  senha: z.string().min(1),
});

// Hash "de mentira" só para gastar o mesmo tempo do bcrypt.compare real
// quando o e-mail não existe — evita que alguém descubra, pela diferença de
// tempo de resposta, se um e-mail está cadastrado no sistema ou não.
const HASH_FALSO = '$2a$10$CwTycUXWue0Thq9StjUM0uJ8Kj9AeCXwJhH0P0P4VYE0hCBpQjPWm';

export async function login(req: Request, res: Response) {
  const dados = loginSchema.parse(req.body);

  const emailHash = hashParaBusca(normalizarEmail(dados.email));
  const usuario = await prisma.usuario.findUnique({
    where: { emailHash },
    include: { carteira: { select: { id: true, nome: true } } },
  });

  if (!usuario || !usuario.ativo) {
    await bcrypt.compare(dados.senha, HASH_FALSO);
    throw new UnauthorizedError('E-mail ou senha inválidos.');
  }

  const senhaValida = await bcrypt.compare(dados.senha, usuario.senhaHash);
  if (!senhaValida) {
    throw new UnauthorizedError('E-mail ou senha inválidos.');
  }

  const token = assinarToken({
    sub: usuario.id,
    role: usuario.role,
    nome: usuario.nome,
    carteiraId: usuario.carteiraId,
  });

  res.json({
    token,
    usuario: {
      id: usuario.id,
      nome: usuario.nome,
      email: descriptografar(usuario.email),
      role: usuario.role,
      carteiraId: usuario.carteiraId,
      carteira: usuario.carteira,
    },
  });
}

export async function me(req: Request, res: Response) {
  if (!req.usuario) throw new AppError('Não autenticado.', 401);

  const usuario = await prisma.usuario.findUnique({
    where: { id: req.usuario.sub },
    select: {
      id: true,
      nome: true,
      email: true,
      role: true,
      ativo: true,
      carteiraId: true,
      carteira: { select: { id: true, nome: true } },
    },
  });

  if (!usuario) throw new AppError('Usuário não encontrado.', 404);

  res.json({ ...usuario, email: descriptografar(usuario.email) });
}
