import { prisma } from '../config/prisma';

type TipoNotificacao = 'VENCIMENTO_PROXIMO' | 'PAGAMENTO_NAO_REGISTRADO' | 'PAGAMENTO_REGISTRADO';

export async function criarNotificacao(params: {
  tipo: TipoNotificacao;
  clienteId: string;
  emprestimoId: string;
  parcelaId: string;
  mensagem: string;
}) {
  return prisma.notificacao.create({ data: params });
}

export function mensagemPagamentoNaoRegistrado(nomeCliente: string, horaLimite: string) {
  return `O prazo de pagamento do cliente ${nomeCliente} passou às ${horaLimite} e o pagamento ainda não foi registrado no sistema. Caso o pagamento ainda não tenha sido realizado, poderão ser aplicados juros de atraso conforme as condições do empréstimo.`;
}

export function mensagemVencimentoProximo(nomeCliente: string, horaLimite: string) {
  return `O pagamento de ${nomeCliente} vence hoje às ${horaLimite}.`;
}

export function mensagemPagamentoRegistrado(nomeCliente: string) {
  return `Pagamento de ${nomeCliente} registrado com sucesso.`;
}

export async function listarNotificacoes(params: { apenasNaoLidas?: boolean; limite?: number }) {
  return prisma.notificacao.findMany({
    where: params.apenasNaoLidas ? { lida: false } : undefined,
    orderBy: { createdAt: 'desc' },
    take: params.limite ?? 50,
    include: {
      cliente: { select: { id: true, nomeCompleto: true } },
      emprestimo: { select: { id: true, numero: true } },
      parcela: { select: { id: true, numero: true, status: true } },
    },
  });
}

export async function marcarNotificacaoComoLida(id: string) {
  return prisma.notificacao.update({ where: { id }, data: { lida: true } });
}

export async function marcarTodasComoLidas() {
  return prisma.notificacao.updateMany({ where: { lida: false }, data: { lida: true } });
}
