import { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma';
import { UnauthorizedError } from '../utils/errors';
import { verificarToken } from '../utils/jwt';
import type { Role } from '../utils/papeis';

/**
 * Autentica a requisição via JWT e revalida, a cada request, se o usuário
 * ainda está ativo e qual o role atual dele no banco.
 *
 * O token só é reemitido no login — sem essa revalidação, um usuário
 * desativado (ou rebaixado de ADMIN pra OPERADOR) continuaria com o acesso
 * antigo até o token expirar (JWT_EXPIRES_IN, até 8h por padrão). O login já
 * bloqueia usuário inativo, mas nada revalidava isso durante a sessão.
 *
 * Usamos .then/.catch(next) em vez de async/await pra manter a função
 * síncrona-na-assinatura: middlewares async do Express 4 não propagam
 * rejeição de Promise pro error handler sozinhos (precisaria envolver com
 * asyncHandler em todo lugar que usa `autenticar`, que é praticamente toda
 * rota autenticada do sistema).
 */
export function autenticar(req: Request, _res: Response, next: NextFunction) {
  const header = req.headers.authorization;

  if (!header || !header.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Token não informado.'));
  }

  const token = header.substring(7);

  let payload;
  try {
    payload = verificarToken(token);
  } catch {
    return next(new UnauthorizedError('Token inválido ou expirado.'));
  }

  prisma.usuario
    .findUnique({ where: { id: payload.sub }, select: { ativo: true, role: true, carteiraId: true } })
    .then((usuario: { ativo: boolean; role: Role; carteiraId: string | null } | null) => {
      if (!usuario || !usuario.ativo) {
        return next(new UnauthorizedError('Sessão inválida. Faça login novamente.'));
      }

      // Role e carteira vêm sempre frescos do banco (não do token) — se o
      // usuário foi promovido/rebaixado ou movido de carteira, o efeito é
      // imediato na próxima requisição, sem esperar o token expirar.
      req.usuario = { ...payload, role: usuario.role, carteiraId: usuario.carteiraId };
      next();
    })
    .catch(next);
}
