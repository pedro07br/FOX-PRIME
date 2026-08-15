import { Request, Response } from 'express';
import {
  listarNotificacoes,
  marcarNotificacaoComoLida,
  marcarTodasComoLidas,
} from '../services/notificacao.service';
import { escopoCarteiraCliente } from '../utils/escopoCarteira';

// Notificação segue o mesmo escopo de carteira do resto do sistema: ADMIN e
// LIBERACAO enxergam (e podem marcar como lida) notificações de qualquer
// carteira; OPERADOR só as da própria — tanto pra listar quanto pra marcar
// como lida, individualmente ou em massa (ver escopoCarteira.ts).

export async function listar(req: Request, res: Response) {
  const apenasNaoLidas = req.query.apenasNaoLidas === 'true';
  const notificacoes = await listarNotificacoes({
    apenasNaoLidas,
    escopoCliente: escopoCarteiraCliente(req),
  });
  res.json(notificacoes);
}

export async function marcarComoLida(req: Request, res: Response) {
  const notificacao = await marcarNotificacaoComoLida(req.params.id, escopoCarteiraCliente(req));
  res.json(notificacao);
}

export async function marcarTodas(req: Request, res: Response) {
  await marcarTodasComoLidas(escopoCarteiraCliente(req));
  res.status(204).send();
}
