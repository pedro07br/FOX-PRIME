import { prisma } from '../config/prisma';

export type ClassificacaoCliente = 'NEUTRO' | 'BOM' | 'RUIM';

const DIAS_ATRASO_PARA_RUIM = 3;
const EMPRESTIMOS_QUITADOS_PARA_BOM = 2;

/**
 * Classificação automática de relacionamento (cliente bom/ruim), conforme
 * definido pelo negócio:
 *
 * - RUIM: já teve alguma parcela (não cancelada) com 3 ou mais dias de
 *   atraso em algum momento. Isso cobre tanto quem está atrasado agora
 *   quanto quem atrasou e só pagou depois — `diasAtraso` não é zerado
 *   quando a parcela é paga, ele fica registrado como histórico. É
 *   proposital: um atraso de 3+ dias marca o cliente mesmo que ele tenha
 *   quitado depois, já que o objetivo é sinalizar quem não deve mais
 *   trabalhar com a empresa.
 * - BOM: nenhuma parcela na condição acima E já quitou 2 ou mais
 *   empréstimos (voltou a pegar emprestado / renovou mais de uma vez sem
 *   cair na regra de atraso).
 * - NEUTRO: nem um nem outro — cliente novo, ainda sem histórico
 *   suficiente para classificar em qualquer direção.
 *
 * Essa classificação é apenas o valor "automático" — um admin pode
 * sobrepor com `classificacaoManual` (ver classificacaoEfetiva abaixo).
 */
export async function recalcularClassificacaoCliente(clienteId: string): Promise<ClassificacaoCliente> {
  const [parcelaAtrasada, emprestimosQuitados] = await Promise.all([
    prisma.parcela.findFirst({
      where: {
        status: { not: 'CANCELADO' },
        diasAtraso: { gte: DIAS_ATRASO_PARA_RUIM },
        emprestimo: { clienteId },
      },
      select: { id: true },
    }),
    prisma.emprestimo.count({ where: { clienteId, status: 'QUITADO' } }),
  ]);

  const classificacao: ClassificacaoCliente = parcelaAtrasada
    ? 'RUIM'
    : emprestimosQuitados >= EMPRESTIMOS_QUITADOS_PARA_BOM
      ? 'BOM'
      : 'NEUTRO';

  await prisma.cliente.update({
    where: { id: clienteId },
    data: { classificacaoAutomatica: classificacao },
  });

  return classificacao;
}

/** Recalcula em lote (usado pelo job de vencimentos, que pode tocar vários clientes numa execução). */
export async function recalcularClassificacaoClientes(clienteIds: Iterable<string>): Promise<void> {
  const idsUnicos = [...new Set(clienteIds)];
  for (const id of idsUnicos) {
    await recalcularClassificacaoCliente(id);
  }
}

/** A classificação "efetiva" que a UI deve mostrar: manual sobrepõe automática. */
export function classificacaoEfetiva(cliente: {
  classificacaoManual?: string | null;
  classificacaoAutomatica?: string | null;
}): ClassificacaoCliente {
  return (
    (cliente.classificacaoManual as ClassificacaoCliente | null | undefined) ??
    (cliente.classificacaoAutomatica as ClassificacaoCliente | undefined) ??
    'NEUTRO'
  );
}
