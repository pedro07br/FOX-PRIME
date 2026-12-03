import { beforeEach, describe, expect, it, vi } from 'vitest';

// Prisma em memória, só com o que o job e o serviço de notificação usam.
// Cada teste monta a lista de parcelas em `estado.parcelas`.
const estado = vi.hoisted(() => ({
  parcelas: [] as Array<Record<string, any>>,
  notificacoes: [] as Array<Record<string, any>>,
  statusEmprestimo: {} as Record<string, string>,
}));

vi.mock('../config/env', () => ({ env: { VENCIMENTO_CRON: '*/15 * * * *' } }));
vi.mock('../services/classificacaoCliente.service', () => ({
  recalcularClassificacaoClientes: vi.fn(async () => undefined),
}));
vi.mock('../config/prisma', () => {
  const parcela = {
    findMany: vi.fn(async ({ where }: any) => {
      if (where.dataVencimento) {
        // consulta dos "vencem hoje" (lembrete preventivo)
        return estado.parcelas
          .filter(
            (p) =>
              p.status === where.status &&
              p.dataVencimento >= where.dataVencimento.gte &&
              p.dataVencimento <= where.dataVencimento.lte,
          )
          .map((p) => ({
            ...p,
            notificacoes: estado.notificacoes.filter((n) => n.parcelaId === p.id && n.tipo === 'VENCIMENTO_PROXIMO'),
          }));
      }
      return estado.parcelas.filter((p) => where.status.in.includes(p.status)).map((p) => ({ ...p }));
    }),
    updateMany: vi.fn(async ({ where, data }: any) => {
      const p = estado.parcelas.find((x) => x.id === where.id);
      if (!p) return { count: 0 };
      if (where.status?.in && !where.status.in.includes(p.status)) return { count: 0 };
      if (
        where.notificacaoAtrasoEnviada !== undefined &&
        p.notificacaoAtrasoEnviada !== where.notificacaoAtrasoEnviada
      ) {
        return { count: 0 };
      }
      Object.assign(p, data);
      return { count: 1 };
    }),
  };
  const notificacao = {
    create: vi.fn(async ({ data }: any) => {
      const n = {
        id: `n${estado.notificacoes.length + 1}`,
        lida: false,
        ...data,
      };
      estado.notificacoes.push(n);
      return n;
    }),
  };
  const emprestimo = {
    // sincronização ATIVO <-> ATRASADO, avaliada sobre as parcelas em memória
    updateMany: vi.fn(async ({ where, data }: any) => {
      const ids = [...new Set(estado.parcelas.map((p) => p.emprestimoId))];
      let count = 0;
      for (const id of ids) {
        const doEmprestimo = estado.parcelas.filter((p) => p.emprestimoId === id);
        const st = estado.statusEmprestimo[id] ?? 'ATIVO';
        if (st !== where.status) continue;
        const temAtrasada = doEmprestimo.some((p) => p.status === 'ATRASADO');
        if (where.parcelas.some && !temAtrasada) continue;
        if (where.parcelas.none && temAtrasada) continue;
        estado.statusEmprestimo[id] = data.status;
        count++;
      }
      return { count };
    }),
  };
  const prisma: any = { parcela, notificacao, emprestimo };
  prisma.$transaction = vi.fn(async (fn: (tx: any) => unknown) => fn(prisma));
  return { prisma };
});

import { verificarVencimentos } from './verificarVencimentos.job';

function novaParcela(over: Record<string, any> = {}) {
  return {
    id: 'p1',
    emprestimoId: 'e1',
    numero: 1,
    status: 'PENDENTE',
    dataVencimento: new Date('2026-12-02T00:00:00Z'), // como o input date chega: dia de calendário em UTC
    horaLimite: '18:00',
    valorPrevisto: 100,
    valorPago: 0,
    jurosAtraso: 0,
    notificacaoAtrasoEnviada: false,
    emprestimo: {
      clienteId: 'c1',
      cliente: { nomeCompleto: 'Maria Teste' },
      multaHoraAtrasoTipo: 'FIXO',
      multaHoraAtrasoValor: 0,
      multaHoraAtrasoLimiteVezes: 0,
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 1,
    },
    ...over,
  };
}

// Horário de Brasília (o fuso de negócio), independente do TZ da máquina que roda o teste.
const brt = (dataHora: string) => new Date(`${dataHora}:00-03:00`);

const alertas = () => estado.notificacoes.filter((n) => n.tipo === 'PAGAMENTO_NAO_REGISTRADO');

beforeEach(() => {
  estado.parcelas = [];
  estado.notificacoes = [];
  estado.statusEmprestimo = {};
});

describe('verificarVencimentos: alerta de pagamento não registrado', () => {
  it('não alerta enquanto o prazo do dia não passou', async () => {
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-02T17:00'));
    expect(alertas()).toHaveLength(0);
  });

  it('alerta minutos depois do horário-limite, no mesmo dia (antes era só após a meia-noite)', async () => {
    estado.parcelas = [novaParcela()];
    const r = await verificarVencimentos(brt('2026-12-02T18:15'));

    expect(r.alertasAtraso).toBe(1);
    expect(alertas()).toHaveLength(1);
    expect(alertas()[0]).toMatchObject({
      clienteId: 'c1',
      emprestimoId: 'e1',
      parcelaId: 'p1',
      lida: false,
    });
    expect(alertas()[0].mensagem).toContain('Maria Teste');
    expect(alertas()[0].mensagem).toContain('18:00');
    expect(estado.parcelas[0].notificacaoAtrasoEnviada).toBe(true);
    // ainda no mesmo dia: continua PENDENTE (só vira ATRASADO depois da meia-noite)
    expect(estado.parcelas[0].status).toBe('PENDENTE');
  });

  it('alerta quando o servidor só roda no dia seguinte (já ATRASADO)', async () => {
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-03T08:00'));
    expect(alertas()).toHaveLength(1);
    expect(estado.parcelas[0].status).toBe('ATRASADO');
  });

  it('alerta também parcela PARCIAL (pagou só uma parte)', async () => {
    estado.parcelas = [novaParcela({ status: 'PARCIAL', valorPago: 40 })];
    await verificarVencimentos(brt('2026-12-02T19:00'));
    expect(alertas()).toHaveLength(1);
  });

  it('não repete o alerta nas execuções seguintes do job', async () => {
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-02T18:15'));
    await verificarVencimentos(brt('2026-12-02T18:30'));
    await verificarVencimentos(brt('2026-12-03T09:00'));
    expect(alertas()).toHaveLength(1);
  });

  it('não alerta parcela que já foi notificada antes', async () => {
    estado.parcelas = [novaParcela({ notificacaoAtrasoEnviada: true })];
    const r = await verificarVencimentos(brt('2026-12-03T09:00'));
    expect(r.alertasAtraso).toBe(0);
    expect(alertas()).toHaveLength(0);
  });

  it('duas execuções simultâneas geram um único alerta', async () => {
    estado.parcelas = [novaParcela()];
    const agora = brt('2026-12-02T18:15');
    await Promise.all([verificarVencimentos(agora), verificarVencimentos(agora)]);
    expect(alertas()).toHaveLength(1);
  });
});

describe('verificarVencimentos: lembrete de vencimento hoje', () => {
  it('avisa uma vez, no dia do vencimento em Brasília, antes do horário-limite', async () => {
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-01T22:00')); // véspera: nada
    expect(estado.notificacoes).toHaveLength(0);

    const r = await verificarVencimentos(brt('2026-12-02T08:00'));
    expect(r.lembretesHoje).toBe(1);
    await verificarVencimentos(brt('2026-12-02T10:00'));
    expect(estado.notificacoes.filter((n) => n.tipo === 'VENCIMENTO_PROXIMO')).toHaveLength(1);
    expect(alertas()).toHaveLength(0);
  });
});

describe('verificarVencimentos: pagamento parcial de parcela atrasada', () => {
  it('parcela PARCIAL em atraso volta a ATRASADO (não some da inadimplência)', async () => {
    estado.parcelas = [novaParcela({ status: 'PARCIAL', valorPago: 40 })];
    await verificarVencimentos(brt('2026-12-03T08:00'));
    expect(estado.parcelas[0].status).toBe('ATRASADO');
  });

  it('não reduz juros já lançados depois de um pagamento parcial', async () => {
    // 2 dias de atraso sobre 100: multa 2 + juros 2 = 4 → valorAtualizado 104
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-04T08:00'));
    expect(estado.parcelas[0].valorAtualizado).toBe(104);

    // cliente paga 50: recalcular sobre o saldo de 50 daria só 2 de juros
    Object.assign(estado.parcelas[0], { valorPago: 50, status: 'ATRASADO' });
    await verificarVencimentos(brt('2026-12-04T09:00'));
    expect(estado.parcelas[0].jurosAtraso).toBe(4);
    expect(estado.parcelas[0].valorAtualizado).toBe(104);
  });

  it('pagou parte dos juros: a parcela não trava com saldo negativo', async () => {
    estado.parcelas = [novaParcela()];
    await verificarVencimentos(brt('2026-12-04T08:00')); // 104
    Object.assign(estado.parcelas[0], { valorPago: 102, status: 'ATRASADO' });
    await verificarVencimentos(brt('2026-12-05T08:00'));

    const p = estado.parcelas[0];
    expect(p.valorAtualizado).toBe(104);
    expect(p.valorAtualizado - p.valorPago).toBe(2); // ainda dá pra pagar os 2 que faltam
    expect(p.status).toBe('ATRASADO');
  });
});

describe('verificarVencimentos: status do empréstimo acompanha as parcelas', () => {
  it('empréstimo ATIVO vira ATRASADO quando uma parcela atrasa, e volta a ATIVO depois de pago', async () => {
    estado.parcelas = [novaParcela()];
    estado.statusEmprestimo = { e1: 'ATIVO' };
    await verificarVencimentos(brt('2026-12-02T19:00')); // mesmo dia: ainda não é atraso
    expect(estado.statusEmprestimo.e1).toBe('ATIVO');

    await verificarVencimentos(brt('2026-12-03T08:00'));
    expect(estado.statusEmprestimo.e1).toBe('ATRASADO');

    estado.parcelas[0].status = 'PAGO';
    await verificarVencimentos(brt('2026-12-03T09:00'));
    expect(estado.statusEmprestimo.e1).toBe('ATIVO');
  });
});

describe('verificarVencimentos: falha ao gravar o aviso', () => {
  it('não trava a cobrança das outras parcelas (antes a rotina inteira parava)', async () => {
    const { prisma } = await import('../config/prisma');
    const create = prisma.notificacao.create as unknown as ReturnType<typeof vi.fn>;
    create.mockRejectedValueOnce(new Error('Data too long for column mensagem'));
    const erroLog = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    estado.parcelas = [novaParcela({ id: 'p1' }), novaParcela({ id: 'p2', emprestimoId: 'e2' })];
    const r = await verificarVencimentos(brt('2026-12-03T08:00'));

    expect(estado.parcelas.map((p) => p.status)).toEqual(['ATRASADO', 'ATRASADO']);
    expect(r.atrasadas).toBe(2);
    expect(alertas()).toHaveLength(1); // só a 2ª conseguiu gravar o aviso
    expect(erroLog).toHaveBeenCalled();
    erroLog.mockRestore();
  });
});
