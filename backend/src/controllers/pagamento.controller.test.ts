import { beforeEach, describe, expect, it, vi } from 'vitest';

// Banco, classificação, auditoria e notificações mockados: o foco aqui é a
// regra "recalcular juros/multa na hora de registrar o pagamento".
vi.mock('../config/prisma', () => {
  const parcela = { findUnique: vi.fn(), updateMany: vi.fn(), update: vi.fn(), count: vi.fn() };
  const tx = {
    parcela,
    pagamento: { create: vi.fn(async () => ({ id: 'pg1' })) },
    documento: { create: vi.fn() },
    notificacao: { updateMany: vi.fn() },
    emprestimo: { update: vi.fn(), updateMany: vi.fn(async () => ({ count: 0 })) },
  };
  return {
    prisma: {
      parcela,
      pagamento: { findUnique: vi.fn() },
      $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)),
    },
  };
});
vi.mock('../services/classificacaoCliente.service', () => ({ recalcularClassificacaoCliente: vi.fn() }));
vi.mock('../services/auditoria.service', () => ({ registrarLog: vi.fn() }));
vi.mock('../services/notificacao.service', () => ({
  criarNotificacao: vi.fn(),
  mensagemPagamentoRegistrado: vi.fn(() => 'ok'),
}));

import { prisma } from '../config/prisma';
import { registrarPagamento } from './pagamento.controller';

const parcelaMock = prisma.parcela as unknown as Record<string, ReturnType<typeof vi.fn>>;

function parcelaBase(extra: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    emprestimoId: 'e1',
    status: 'PENDENTE',
    dataVencimento: new Date('2026-12-02'), // gravado como meia-noite UTC
    horaLimite: '18:00',
    valorPrevisto: 1000,
    valorPago: 0,
    valorAtualizado: 1000, // job ainda não rodou: sem juros
    dataPagamento: null,
    emprestimo: {
      status: 'ATIVO',
      clienteId: 'c1',
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 0.033,
      multaHoraAtrasoTipo: 'FIXO',
      multaHoraAtrasoValor: 0,
      multaHoraAtrasoLimiteVezes: 0,
      cliente: { carteiraId: null, nomeCompleto: 'Fulano' },
    },
    ...extra,
  };
}

function req(valorPago: number) {
  return {
    usuario: { sub: 'u1', perfil: 'ADMIN' },
    body: { parcelaId: 'p1', valorPago, formaPagamento: 'PIX' },
  } as never;
}

const res = { status: vi.fn(() => res), json: vi.fn() } as never;

describe('registrarPagamento — juros em dia no momento do pagamento', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
    parcelaMock.updateMany.mockResolvedValue({ count: 1 });
    parcelaMock.count.mockResolvedValue(1);
  });

  it('parcela vencida ontem e ainda sem juros gravados: aplica multa + juros e recusa pagar só o valor original como quitação', async () => {
    vi.setSystemTime(new Date('2026-12-03T09:00:00-03:00'));
    parcelaMock.findUnique.mockResolvedValue(parcelaBase());
    // valorAtualizado no banco (após o updateMany) = 1020.33
    parcelaMock.update
      .mockResolvedValueOnce({ valorPago: 1000, valorAtualizado: 1020.33, diasAtraso: 1, dataPagamento: null })
      .mockImplementationOnce(async ({ data }: { data: { status: string } }) => ({ status: data.status }));

    await registrarPagamento(req(1000), res);

    expect(parcelaMock.updateMany).toHaveBeenCalledWith({
      where: { id: 'p1', status: { in: ['PENDENTE', 'PARCIAL', 'ATRASADO'] } },
      data: { horasAtraso: 6, diasAtraso: 1, jurosAtraso: 20.33, valorAtualizado: 1020.33, status: 'ATRASADO' },
    });
    // 1000 pagos de 1020,33 => não quita; e como já está em atraso, continua
    // ATRASADO (como PARCIAL sumiria da inadimplência)
    expect(parcelaMock.update.mock.calls[1][0].data.status).toBe('ATRASADO');
  });

  it('aceita o pagamento do valor com juros (antes era recusado como "maior que o saldo")', async () => {
    vi.setSystemTime(new Date('2026-12-03T09:00:00-03:00'));
    parcelaMock.findUnique.mockResolvedValue(parcelaBase());
    parcelaMock.update
      .mockResolvedValueOnce({ valorPago: 1020.33, valorAtualizado: 1020.33, dataPagamento: null })
      .mockImplementationOnce(async ({ data }: { data: { status: string } }) => ({ status: data.status }));

    await expect(registrarPagamento(req(1020.33), res)).resolves.toBeUndefined();
    expect(parcelaMock.update.mock.calls[1][0].data.status).toBe('PAGO');
  });

  it('antes do horário-limite não mexe nos encargos', async () => {
    vi.setSystemTime(new Date('2026-12-02T17:00:00-03:00'));
    parcelaMock.findUnique.mockResolvedValue(parcelaBase());
    parcelaMock.update
      .mockResolvedValueOnce({ valorPago: 1000, valorAtualizado: 1000, dataPagamento: null })
      .mockImplementationOnce(async ({ data }: { data: { status: string } }) => ({ status: data.status }));

    await registrarPagamento(req(1000), res);

    expect(parcelaMock.updateMany).not.toHaveBeenCalled();
    expect(parcelaMock.update.mock.calls[1][0].data.status).toBe('PAGO');
  });

  it('nunca reduz encargos já gravados pelo job', async () => {
    vi.setSystemTime(new Date('2026-12-03T09:00:00-03:00'));
    parcelaMock.findUnique.mockResolvedValue(parcelaBase({ status: 'ATRASADO', valorAtualizado: 1050, jurosAtraso: 50 }));
    parcelaMock.update
      .mockResolvedValueOnce({ valorPago: 1050, valorAtualizado: 1050, dataPagamento: null })
      .mockImplementationOnce(async ({ data }: { data: { status: string } }) => ({ status: data.status }));

    await registrarPagamento(req(1050), res);

    expect(parcelaMock.updateMany).not.toHaveBeenCalled();
  });
});
