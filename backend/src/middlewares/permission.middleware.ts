import { NextFunction, Request, Response } from 'express';
import { ForbiddenError, UnauthorizedError } from '../utils/errors';

type Role = 'ADMIN' | 'OPERADOR' | 'LIBERACAO';

/**
 * Restringe o acesso a uma rota a determinados perfis de usuario.
 * Uso: router.delete('/:id', autenticar, permitir('ADMIN'), controller)
 */
export function permitir(...papeis: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.usuario) {
      throw new UnauthorizedError();
    }

    if (!papeis.includes(req.usuario.role)) {
      throw new ForbiddenError();
    }

    next();
  };
}
