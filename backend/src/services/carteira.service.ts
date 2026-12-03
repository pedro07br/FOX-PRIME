import { prisma } from '../config/prisma';
import { AppError } from '../utils/errors';

/**
 * Confere se a carteira escolhida pra um cliente ou usuário existe e está
 * ativa. Sem isso, um id errado estourava como erro de chave estrangeira e o
 * usuário via "existem registros vinculados", que não tem nada a ver.
 * Carteira desativada some das opções de atribuição (ver removerCarteira),
 * mas o que já estava nela continua funcionando.
 */
export async function garantirCarteiraAtiva(carteiraId: string | null | undefined): Promise<void> {
  if (!carteiraId) return;
  const carteira = await prisma.carteira.findUnique({ where: { id: carteiraId }, select: { ativo: true } });
  if (!carteira) throw new AppError('Carteira não encontrada. Escolha outra carteira.', 400);
  if (!carteira.ativo) throw new AppError('Esta carteira está desativada. Escolha outra carteira.', 400);
}
