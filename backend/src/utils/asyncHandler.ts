import { NextFunction, Request, Response } from 'express';

type Handler = (req: Request, res: Response, next: NextFunction) => Promise<unknown>;

/**
 * Envolve um controller assincrono para que erros/rejeicoes de Promise
 * caiam automaticamente no errorMiddleware, sem precisar de try/catch em cada rota.
 */
export function asyncHandler(fn: Handler) {
  return (req: Request, res: Response, next: NextFunction) => {
    fn(req, res, next).catch(next);
  };
}
