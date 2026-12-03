import { Request } from 'express';
import { restritoACarteira } from './papeis';

/**
 * Toda visibilidade de cliente (e, por tabela, de empréstimo/parcela/
 * pagamento, que sempre pendura de um cliente) passa por aqui:
 *
 * - ADMIN e LIBERACAO não têm restrição — veem tudo. Se quiser, pode passar
 *   `?carteiraId=` na query pra filtrar voluntariamente por uma carteira
 *   específica (usado nos relatórios e na listagem de clientes). LIBERACAO
 *   precisa desse acesso irrestrito pra poder conferir qualquer cliente,
 *   de qualquer carteira, antes de liberar um empréstimo novo ou renovação.
 * - OPERADOR e VENDEDOR só enxergam a própria carteira (`usuario.carteiraId`).
 *   Se ainda não tiverem nenhuma atribuída, o filtro aponta pra um id que
 *   nunca existe de verdade — resultado vazio, em vez de (por engano)
 *   devolver tudo. É isso que impede um vendedor de pegar cliente de outra
 *   carteira.
 *
 * Retorna um fragmento de `where` do Prisma pronto pra espalhar: em queries
 * de Cliente direto (`{ ...escopoCarteiraCliente(req) }`) ou em queries de
 * modelos relacionados, aninhado (`{ cliente: escopoCarteiraCliente(req) }`).
 */
export function escopoCarteiraCliente(req: Request): Record<string, unknown> {
  const usuario = req.usuario;

  if (!usuario) return { carteiraId: '__sem_acesso__' };

  if (!restritoACarteira(usuario.role)) {
    const carteiraId = req.query.carteiraId ? String(req.query.carteiraId) : undefined;
    return carteiraId ? { carteiraId } : {};
  }

  return { carteiraId: usuario.carteiraId ?? '__sem_acesso__' };
}

/**
 * Confere se o `carteiraId` de um registro já carregado (cliente, ou
 * emprestimo/parcela/pagamento já incluído com o cliente) está dentro do
 * escopo de quem está pedindo. Uso típico: depois de um `findUnique`, antes
 * de devolver o registro — se retornar false, o controller deve responder
 * como se o registro não existisse (`NotFoundError`), não como "proibido"
 * (pra não confirmar pra quem não tem acesso que aquele id existe).
 */
export function dentroDaCarteira(req: Request, carteiraIdDoRegistro: string | null | undefined): boolean {
  const usuario = req.usuario;
  if (!usuario) return false;
  if (!restritoACarteira(usuario.role)) return true;
  return !!usuario.carteiraId && usuario.carteiraId === carteiraIdDoRegistro;
}

/**
 * Carteira que um cliente novo deve receber:
 * - OPERADOR e VENDEDOR: sempre a carteira do próprio usuário — qualquer
 *   carteiraId vindo do corpo da requisição é ignorado (não é escolha dele).
 *   Sem carteira atribuída, devolve `undefined` e o controller recusa o
 *   cadastro (senão o cliente ficaria "órfão", invisível pra quem cadastrou).
 * - ADMIN e LIBERACAO: escolhem livremente (inclusive deixar sem carteira).
 */
export function carteiraParaNovoCliente(
  req: Request,
  carteiraIdSolicitada?: string | null,
): string | null | undefined {
  const usuario = req.usuario;
  if (!usuario) return undefined;
  if (!restritoACarteira(usuario.role)) return carteiraIdSolicitada || null;
  return usuario.carteiraId ?? undefined;
}
