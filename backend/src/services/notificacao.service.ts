import { prisma } from '../config/prisma';
import { NotFoundError } from '../utils/errors';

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

/**
 * Cria a notificação "Pagamento não registrado" de uma parcela UMA ÚNICA
 * VEZ. A marcação `notificacaoAtrasoEnviada` é feita com `updateMany`
 * condicionado a `false`, na mesma transação da criação da notificação:
 * se duas execuções do job (ou duas instâncias do servidor) pegarem a mesma
 * parcela ao mesmo tempo, só uma consegue virar a flag e só ela cria a
 * notificação; e se a criação falhar, a flag volta junto com o rollback e a
 * próxima execução tenta de novo.
 *
 * Retorna true se a notificação foi criada agora.
 */
export async function notificarPagamentoNaoRegistrado(parcela: {
  id: string;
  emprestimoId: string;
  horaLimite: string;
  emprestimo: { clienteId: string; cliente: { nomeCompleto: string } };
}): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const { count } = await tx.parcela.updateMany({
      where: { id: parcela.id, notificacaoAtrasoEnviada: false },
      data: { notificacaoAtrasoEnviada: true },
    });
    if (count === 0) return false;

    await tx.notificacao.create({
      data: {
        tipo: 'PAGAMENTO_NAO_REGISTRADO',
        clienteId: parcela.emprestimo.clienteId,
        emprestimoId: parcela.emprestimoId,
        parcelaId: parcela.id,
        mensagem: mensagemPagamentoNaoRegistrado(parcela.emprestimo.cliente.nomeCompleto, parcela.horaLimite),
      },
    });
    return true;
  });
}

/**
 * `escopoCliente` é o fragmento de `where` devolvido por
 * `escopoCarteiraCliente(req)` (ver utils/escopoCarteira.ts): `{}` pra quem
 * enxerga tudo (ADMIN/LIBERACAO) ou `{ carteiraId }` pra um OPERADOR restrito
 * à própria carteira. Como Notificacao não guarda carteiraId diretamente, o
 * filtro é sempre aninhado através do cliente (`where.cliente = escopoCliente`).
 */
export async function listarNotificacoes(params: {
  apenasNaoLidas?: boolean;
  limite?: number;
  escopoCliente: Record<string, unknown>;
}) {
  const where: Record<string, unknown> = {};
  if (params.apenasNaoLidas) where.lida = false;
  if (Object.keys(params.escopoCliente).length > 0) where.cliente = params.escopoCliente;

  return prisma.notificacao.findMany({
    where,
    orderBy: { createdAt: 'desc' },
    take: params.limite ?? 50,
    include: {
      cliente: { select: { id: true, nomeCompleto: true } },
      emprestimo: { select: { id: true, numero: true } },
      parcela: { select: { id: true, numero: true, status: true } },
    },
  });
}

/**
 * `updateMany` com o escopo embutido no próprio `where` (em vez de um
 * `findUnique` + checagem à parte) garante numa única query que a
 * notificação existe E está dentro do escopo de quem está pedindo — se
 * `count` vier 0, não dá pra saber (nem importa) se foi porque o id não
 * existe ou porque pertence a outra carteira; nos dois casos a resposta é
 * "não encontrado", pelo mesmo motivo de não confirmar existência de
 * registro fora do escopo usado no resto do sistema (ver dentroDaCarteira).
 */
export async function marcarNotificacaoComoLida(id: string, escopoCliente: Record<string, unknown>) {
  const where: Record<string, unknown> = { id };
  if (Object.keys(escopoCliente).length > 0) where.cliente = escopoCliente;

  const { count } = await prisma.notificacao.updateMany({
    where,
    data: { lida: true },
  });
  if (count === 0) throw new NotFoundError('Notificação');

  return prisma.notificacao.findUnique({ where: { id } });
}

export async function marcarTodasComoLidas(escopoCliente: Record<string, unknown>) {
  const where: Record<string, unknown> = { lida: false };
  if (Object.keys(escopoCliente).length > 0) where.cliente = escopoCliente;

  return prisma.notificacao.updateMany({ where, data: { lida: true } });
}
