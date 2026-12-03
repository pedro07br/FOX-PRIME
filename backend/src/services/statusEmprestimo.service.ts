import { Prisma } from '@prisma/client';
import { prisma } from '../config/prisma';

/**
 * Mantém o status do EMPRÉSTIMO em linha com as parcelas:
 * - ATIVO com alguma parcela ATRASADO  -> ATRASADO
 * - ATRASADO sem nenhuma parcela ATRASADO (pagou o que devia) -> ATIVO
 *
 * Antes só as parcelas mudavam de status; o empréstimo nunca virava
 * ATRASADO sozinho, então o filtro "Atrasado" da lista de empréstimos e o
 * relatório por status ficavam sempre vazios. EM_ANALISE, QUITADO e
 * CANCELADO nunca são tocados aqui.
 *
 * `emprestimoIds` restringe a sincronização (ex: só o empréstimo do
 * pagamento); sem ele, sincroniza todos (usado pelo job de vencimentos).
 */
export async function sincronizarStatusEmprestimos(
  db: Prisma.TransactionClient = prisma,
  emprestimoIds?: string[],
): Promise<{ viraramAtrasados: number; voltaramAtivos: number }> {
  const filtroIds = emprestimoIds ? { id: { in: emprestimoIds } } : {};

  const { count: viraramAtrasados } = await db.emprestimo.updateMany({
    where: { ...filtroIds, status: 'ATIVO', parcelas: { some: { status: 'ATRASADO' } } },
    data: { status: 'ATRASADO' },
  });

  const { count: voltaramAtivos } = await db.emprestimo.updateMany({
    where: { ...filtroIds, status: 'ATRASADO', parcelas: { none: { status: 'ATRASADO' } } },
    data: { status: 'ATIVO' },
  });

  return { viraramAtrasados, voltaramAtivos };
}
