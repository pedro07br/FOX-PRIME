import { beforeEach, describe, expect, it, vi } from 'vitest';

// `recalcularClassificacaoCliente` lê e grava no banco via Prisma — mockamos
// o client aqui pra testar as regras de negócio isoladas, sem precisar de um
// banco de verdade rodando.
vi.mock('../config/prisma', () => ({
  prisma: {
    parcela: { findFirst: vi.fn() },
    emprestimo: { count: vi.fn() },
    cliente: { update: vi.fn() },
  },
}));

import { prisma } from '../config/prisma';
import { classificacaoEfetiva, recalcularClassificacaoCliente } from './classificacaoCliente.service';

describe('classificacaoEfetiva', () => {
  it('classificação manual sempre sobrepõe a automática, mesmo quando são diferentes', () => {
    expect(classificacaoEfetiva({ classificacaoManual: 'BOM', classificacaoAutomatica: 'RUIM' })).toBe('BOM');
    expect(classificacaoEfetiva({ classificacaoManual: 'RUIM', classificacaoAutomatica: 'BOM' })).toBe('RUIM');
  });

  it('sem sobreposição manual, usa a automática', () => {
    expect(classificacaoEfetiva({ classificacaoManual: null, classificacaoAutomatica: 'RUIM' })).toBe('RUIM');
    expect(classificacaoEfetiva({ classificacaoManual: undefined, classificacaoAutomatica: 'BOM' })).toBe('BOM');
  });

  it('sem nenhuma classificação definida, o padrão é NEUTRO', () => {
    expect(classificacaoEfetiva({})).toBe('NEUTRO');
    expect(classificacaoEfetiva({ classificacaoManual: null, classificacaoAutomatica: null })).toBe('NEUTRO');
  });
});

describe('recalcularClassificacaoCliente', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('RUIM: cliente com parcela (não cancelada) que já teve 3+ dias de atraso em algum momento', async () => {
    vi.mocked(prisma.parcela.findFirst).mockResolvedValue({ id: 'parcela-1' } as never);
    vi.mocked(prisma.emprestimo.count).mockResolvedValue(5); // mesmo com vários quitados, RUIM prevalece
    vi.mocked(prisma.cliente.update).mockResolvedValue({} as never);

    const resultado = await recalcularClassificacaoCliente('cliente-1');

    expect(resultado).toBe('RUIM');
    expect(prisma.cliente.update).toHaveBeenCalledWith({
      where: { id: 'cliente-1' },
      data: { classificacaoAutomatica: 'RUIM' },
    });
  });

  it('BOM: nunca teve atraso relevante e já quitou 2+ empréstimos', async () => {
    vi.mocked(prisma.parcela.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.emprestimo.count).mockResolvedValue(2);
    vi.mocked(prisma.cliente.update).mockResolvedValue({} as never);

    const resultado = await recalcularClassificacaoCliente('cliente-2');

    expect(resultado).toBe('BOM');
  });

  it('NEUTRO: sem atraso relevante, mas ainda não quitou 2 empréstimos', async () => {
    vi.mocked(prisma.parcela.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.emprestimo.count).mockResolvedValue(1);
    vi.mocked(prisma.cliente.update).mockResolvedValue({} as never);

    const resultado = await recalcularClassificacaoCliente('cliente-3');

    expect(resultado).toBe('NEUTRO');
  });

  it('a busca por atraso ignora parcelas canceladas (filtro aplicado na query)', async () => {
    vi.mocked(prisma.parcela.findFirst).mockResolvedValue(null);
    vi.mocked(prisma.emprestimo.count).mockResolvedValue(0);
    vi.mocked(prisma.cliente.update).mockResolvedValue({} as never);

    await recalcularClassificacaoCliente('cliente-4');

    expect(prisma.parcela.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ status: { not: 'CANCELADO' }, diasAtraso: { gte: 3 } }),
      }),
    );
  });
});
