import { Request, Response } from 'express';
import {
  listarNotificacoes,
  marcarNotificacaoComoLida,
  marcarTodasComoLidas,
} from '../services/notificacao.service';

export async function listar(req: Request, res: Response) {
  const apenasNaoLidas = req.query.apenasNaoLidas === 'true';
  const notificacoes = await listarNotificacoes({ apenasNaoLidas });
  res.json(notificacoes);
}

export async function marcarComoLida(req: Request, res: Response) {
  const notificacao = await marcarNotificacaoComoLida(req.params.id);
  res.json(notificacao);
}

export async function marcarTodas(_req: Request, res: Response) {
  await marcarTodasComoLidas();
  res.status(204).send();
}
