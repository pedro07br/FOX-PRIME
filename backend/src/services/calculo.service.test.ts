import { describe, expect, it } from 'vitest';
import {
  calcularDiasAtraso,
  calcularEncargoHora,
  calcularEncargosParcela,
  calcularHorasAtraso,
  calcularJurosAtraso,
  calcularValorTotalEmprestimo,
  gerarCronogramaParcelas,
  intervaloVencimentoHoje,
  meiaNoiteAposVencimento,
  momentoLimiteParcela,
  passouHorarioLimite,
  round2,
} from './calculo.service';

describe('round2', () => {
  it('arredonda para 2 casas decimais', () => {
    expect(round2(10.126)).toBe(10.13);
    expect(round2(10.124)).toBe(10.12);
    expect(round2(10)).toBe(10);
  });
});

describe('calcularValorTotalEmprestimo', () => {
  it('juros simples: M = C * (1 + i * n)', () => {
    const resultado = calcularValorTotalEmprestimo({
      valorLiberado: 1000,
      taxaJuros: 5,
      tipoJuros: 'SIMPLES',
      quantidadeParcelas: 10,
    });
    expect(resultado.valorTotal).toBe(1500);
    expect(resultado.valorJuros).toBe(500);
    expect(resultado.valorParcela).toBe(150);
  });

  it('juros composto: M = C * (1 + i)^n', () => {
    const resultado = calcularValorTotalEmprestimo({
      valorLiberado: 1000,
      taxaJuros: 5,
      tipoJuros: 'COMPOSTO',
      quantidadeParcelas: 10,
    });
    // 1000 * 1.05^10 = 1628.894627...
    expect(resultado.valorTotal).toBe(1628.89);
    expect(resultado.valorJuros).toBe(628.89);
    expect(resultado.valorParcela).toBe(162.89);
  });

  it('taxa zero não gera juros em nenhum dos dois modos', () => {
    const simples = calcularValorTotalEmprestimo({
      valorLiberado: 500,
      taxaJuros: 0,
      tipoJuros: 'SIMPLES',
      quantidadeParcelas: 4,
    });
    const composto = calcularValorTotalEmprestimo({
      valorLiberado: 500,
      taxaJuros: 0,
      tipoJuros: 'COMPOSTO',
      quantidadeParcelas: 4,
    });
    expect(simples.valorTotal).toBe(500);
    expect(composto.valorTotal).toBe(500);
  });

  it('juros total: M = C * (1 + i), sem depender do número de parcelas', () => {
    // Exemplo do Pedro: 650 com juros total de 100% (2x) em 24 parcelas.
    const resultado = calcularValorTotalEmprestimo({
      valorLiberado: 650,
      taxaJuros: 100,
      tipoJuros: 'TOTAL',
      quantidadeParcelas: 24,
    });
    expect(resultado.valorTotal).toBe(1300);
    expect(resultado.valorJuros).toBe(650);
    expect(resultado.valorParcela).toBe(54.17);

    // As parcelas somam exatamente o total: a última absorve o arredondamento.
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 24,
      valorParcela: resultado.valorParcela,
      valorTotal: resultado.valorTotal,
      primeiroVencimento: new Date('2026-12-07T00:00:00.000Z'),
      horaLimite: '20:00',
      tipoContrato: 'DIARIO',
    });
    expect(parcelas.slice(0, 23).every((p) => p.valorPrevisto === 54.17)).toBe(true);
    expect(parcelas[23].valorPrevisto).toBe(54.09);
    expect(round2(parcelas.reduce((s, p) => s + p.valorPrevisto, 0))).toBe(1300);
  });

  it('rejeita quantidade de parcelas <= 0', () => {
    expect(() =>
      calcularValorTotalEmprestimo({ valorLiberado: 1000, taxaJuros: 5, tipoJuros: 'SIMPLES', quantidadeParcelas: 0 }),
    ).toThrow();
    expect(() =>
      calcularValorTotalEmprestimo({ valorLiberado: 1000, taxaJuros: 5, tipoJuros: 'SIMPLES', quantidadeParcelas: -1 }),
    ).toThrow();
  });
});

describe('gerarCronogramaParcelas', () => {
  it('contrato MENSAL espaça as parcelas em meses e corrige overflow de fim de mês', () => {
    // 31/jan + 1 mês deve cair em 28/fev/2026 (não é bissexto), não em 3/mar.
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 100,
      valorTotal: 300,
      primeiroVencimento: new Date(Date.UTC(2026, 0, 31)),
      horaLimite: '18:00',
      tipoContrato: 'MENSAL',
    });

    expect(parcelas).toHaveLength(3);
    expect(parcelas[0].dataVencimento).toEqual(new Date(Date.UTC(2026, 0, 31)));
    expect(parcelas[1].dataVencimento).toEqual(new Date(Date.UTC(2026, 1, 28)));
    expect(parcelas[2].dataVencimento).toEqual(new Date(Date.UTC(2026, 2, 31)));
  });

  it('contrato DIARIO espaça as parcelas em dias corridos, cruzando mês normalmente', () => {
    // 30/jan/2026 é sexta, 31/jan é sábado, 1/fev é DOMINGO (pulado) — a
    // 3ª parcela cai em 2/fev (segunda), não em 1/fev.
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 100,
      valorTotal: 300,
      primeiroVencimento: new Date(Date.UTC(2026, 0, 30)),
      horaLimite: '18:00',
      tipoContrato: 'DIARIO',
    });

    expect(parcelas[0].dataVencimento).toEqual(new Date(Date.UTC(2026, 0, 30)));
    expect(parcelas[1].dataVencimento).toEqual(new Date(Date.UTC(2026, 0, 31)));
    expect(parcelas[2].dataVencimento).toEqual(new Date(Date.UTC(2026, 1, 2)));
  });

  it('contrato DIARIO pula domingo no meio do cronograma (regra: domingo não é dia de pagamento)', () => {
    // 31/jan/2026 é sábado -> próxima seria domingo (1/fev, pulado) -> cai
    // em 2/fev (segunda) -> 3/fev (terça).
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 100,
      valorTotal: 300,
      primeiroVencimento: new Date(Date.UTC(2026, 0, 31)),
      horaLimite: '18:00',
      tipoContrato: 'DIARIO',
    });

    expect(parcelas.map((p) => p.dataVencimento)).toEqual([
      new Date(Date.UTC(2026, 0, 31)),
      new Date(Date.UTC(2026, 1, 2)),
      new Date(Date.UTC(2026, 1, 3)),
    ]);
    expect(parcelas.some((p) => p.dataVencimento.getUTCDay() === 0)).toBe(false);
  });

  it('contrato DIARIO com primeiro vencimento caindo num domingo empurra pra segunda', () => {
    // 1/fev/2026 é domingo -> vira 2/fev (segunda) -> 3/fev (terça).
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 2,
      valorParcela: 100,
      valorTotal: 200,
      primeiroVencimento: new Date(Date.UTC(2026, 1, 1)),
      horaLimite: '18:00',
      tipoContrato: 'DIARIO',
    });

    expect(parcelas.map((p) => p.dataVencimento)).toEqual([new Date(Date.UTC(2026, 1, 2)), new Date(Date.UTC(2026, 1, 3))]);
  });

  it('contrato MENSAL não pula domingo (regra é só do cronograma diário)', () => {
    // 1/fev/2026 é domingo, mas contrato mensal não é afetado pela regra.
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 2,
      valorParcela: 100,
      valorTotal: 200,
      primeiroVencimento: new Date(Date.UTC(2026, 1, 1)),
      horaLimite: '18:00',
      tipoContrato: 'MENSAL',
    });

    expect(parcelas[0].dataVencimento).toEqual(new Date(Date.UTC(2026, 1, 1)));
  });

  it('a última parcela absorve a diferença de arredondamento — a soma bate exatamente com o valor total', () => {
    // 1000 / 3 = 333.333... -> parcela de 333.33, mas 3x333.33 = 999.99 (falta 0.01)
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 333.33,
      valorTotal: 1000,
      primeiroVencimento: new Date(Date.UTC(2026, 0, 1)),
      horaLimite: '18:00',
    });

    expect(parcelas[0].valorPrevisto).toBe(333.33);
    expect(parcelas[1].valorPrevisto).toBe(333.33);
    expect(parcelas[2].valorPrevisto).toBe(333.34);

    const soma = parcelas.reduce((s, p) => s + p.valorPrevisto, 0);
    expect(round2(soma)).toBe(1000);
  });

  it('propaga horaLimite e numeração sequencial pra cada parcela', () => {
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 2,
      valorParcela: 50,
      valorTotal: 100,
      primeiroVencimento: new Date(Date.UTC(2026, 5, 1)),
      horaLimite: '20:30',
    });

    expect(parcelas.map((p) => p.numero)).toEqual([1, 2]);
    expect(parcelas.every((p) => p.horaLimite === '20:30')).toBe(true);
  });

  it('sem tipoContrato informado, assume MENSAL por padrão', () => {
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 2,
      valorParcela: 50,
      valorTotal: 100,
      primeiroVencimento: new Date(Date.UTC(2026, 0, 15)),
      horaLimite: '18:00',
    });
    expect(parcelas[1].dataVencimento).toEqual(new Date(Date.UTC(2026, 1, 15)));
  });
});

describe('calcularJurosAtraso', () => {
  it('sem atraso (diasAtraso = 0) não gera nenhum encargo', () => {
    const resultado = calcularJurosAtraso({
      valorOriginal: 300,
      saldoDevedor: 300,
      diasAtraso: 0,
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 0.5,
    });
    expect(resultado).toEqual({ multa: 0, jurosMora: 0, jurosTotal: 0, valorAtualizado: 300 });
  });

  it('saldo devedor zerado (parcela já totalmente paga) não gera encargo mesmo em atraso', () => {
    const resultado = calcularJurosAtraso({
      valorOriginal: 300,
      saldoDevedor: 0,
      diasAtraso: 10,
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 0.5,
    });
    expect(resultado).toEqual({ multa: 0, jurosMora: 0, jurosTotal: 0, valorAtualizado: 300 });
  });

  it('calcula multa fixa + juros de mora proporcional sobre o saldo devedor', () => {
    const resultado = calcularJurosAtraso({
      valorOriginal: 300,
      saldoDevedor: 300,
      diasAtraso: 4,
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 0.5,
    });
    expect(resultado.multa).toBe(6); // 300 * 2%
    expect(resultado.jurosMora).toBe(6); // 300 * 0.5% * 4 dias
    expect(resultado.jurosTotal).toBe(12);
    expect(resultado.valorAtualizado).toBe(312); // valorOriginal + encargos
  });

  it('incide sobre o saldo devedor, não sobre o valor original (pagamento parcial não é penalizado à toa)', () => {
    // Parcela original de 300, mas já pagou 200 -> saldo devedor de 100.
    const resultado = calcularJurosAtraso({
      valorOriginal: 300,
      saldoDevedor: 100,
      diasAtraso: 4,
      multaAtrasoPercentual: 2,
      jurosAtrasoDiaPercentual: 0.5,
    });
    expect(resultado.multa).toBe(2); // 100 * 2%, não 300 * 2%
    expect(resultado.jurosMora).toBe(2); // 100 * 0.5% * 4
    expect(resultado.valorAtualizado).toBe(304); // valorOriginal (300) + encargos (4), não saldoDevedor + encargos
  });
});

// Datas de vencimento chegam do <input type="date"> como "AAAA-MM-DD" e viram
// meia-noite UTC (z.coerce.date). Horário-limite e meia-noite são horário de
// Brasília. Os instantes de "agora" abaixo usam offset explícito (-03:00)
// para que o teste dê o mesmo resultado em qualquer fuso de servidor.
const brt = (iso: string) => new Date(`${iso}-03:00`);

describe('calcularDiasAtraso', () => {
  // Conta a partir de MEIA-NOITE (Brasília) do dia do vencimento — as horas
  // entre o horário-limite e meia-noite são cobradas à parte, por
  // calcularHorasAtraso (ver describe abaixo).
  const dataVencimento = new Date('2026-01-10');

  it('antes de meia-noite do dia do vencimento, ainda não conta dia de atraso', () => {
    expect(calcularDiasAtraso(dataVencimento, brt('2026-01-10T23:59'))).toBe(0);
  });

  it('no próprio dia do vencimento, de manhã, não conta atraso (bug do servidor em BRT)', () => {
    expect(calcularDiasAtraso(dataVencimento, brt('2026-01-10T08:00'))).toBe(0);
  });

  it('logo após meia-noite já conta o 1º dia de atraso', () => {
    expect(calcularDiasAtraso(dataVencimento, brt('2026-01-11T00:01'))).toBe(1);
  });

  it('exatamente 2 dias corridos após meia-noite conta 3 dias de atraso', () => {
    expect(calcularDiasAtraso(dataVencimento, brt('2026-01-13T00:00'))).toBe(3);
  });

  it('um minuto antes de completar mais um dia não soma o dia ainda incompleto', () => {
    expect(calcularDiasAtraso(dataVencimento, brt('2026-01-12T23:59'))).toBe(2);
  });
});

describe('calcularHorasAtraso', () => {
  // Horas completas entre o horário-limite e meia-noite do PRÓPRIO dia do
  // vencimento — depois de meia-noite, quem passa a contar é
  // calcularDiasAtraso, então o valor aqui fica congelado no teto do dia.
  const dataVencimento = new Date('2026-01-10');

  it('antes do horário-limite, ainda não há horas de atraso', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T18:59'))).toBe(0);
  });

  it('16:00 de Brasília não passou do limite das 19:00 (bug do servidor em UTC)', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T16:30'))).toBe(0);
  });

  it('exatamente no horário-limite, ainda não conta', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T19:00'))).toBe(0);
  });

  it('antes de completar 1 hora cheia, ainda conta 0', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T19:59'))).toBe(0);
  });

  it('exatamente 1 hora após o horário-limite conta 1 hora de atraso', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T20:00'))).toBe(1);
  });

  it('conta horas cheias intermediárias (4h30 após o limite = 4 horas)', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-10T23:30'))).toBe(4);
  });

  it('fica limitado ao teto de meia-noite (19h às 24h = no máximo 5 horas)', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-11T00:00'))).toBe(5);
  });

  it('continua congelado no teto do dia mesmo bem depois (já é problema de dias, não de horas)', () => {
    expect(calcularHorasAtraso(dataVencimento, '19:00', brt('2026-01-15T12:00'))).toBe(5);
  });
});

describe('momentoLimiteParcela / passouHorarioLimite', () => {
  const dataVencimento = new Date('2026-12-02');

  it('o limite é o dia do vencimento às horaLimite em Brasília', () => {
    expect(momentoLimiteParcela(dataVencimento, '18:00').toISOString()).toBe('2026-12-02T21:00:00.000Z');
  });

  it('horaLimite inválido cai no padrão 18:00', () => {
    expect(momentoLimiteParcela(dataVencimento, '').toISOString()).toBe('2026-12-02T21:00:00.000Z');
  });

  it('passou do limite assim que o horário é ultrapassado, mesmo sem completar 1 hora', () => {
    expect(passouHorarioLimite(dataVencimento, '18:00', brt('2026-12-02T18:00'))).toBe(false);
    expect(passouHorarioLimite(dataVencimento, '18:00', brt('2026-12-02T18:01'))).toBe(true);
    expect(passouHorarioLimite(dataVencimento, '18:00', brt('2026-12-02T12:00'))).toBe(false);
  });

  it('a meia-noite após o vencimento é 00:00 de Brasília do dia seguinte', () => {
    expect(meiaNoiteAposVencimento(dataVencimento).toISOString()).toBe('2026-12-03T03:00:00.000Z');
  });
});

describe('intervaloVencimentoHoje', () => {
  it('às 22:00 de Brasília "hoje" ainda é o dia corrente (num servidor UTC já seria amanhã)', () => {
    const { inicio, fim } = intervaloVencimentoHoje(brt('2026-12-02T22:00'));
    expect(inicio.toISOString()).toBe('2026-12-02T00:00:00.000Z');
    expect(fim.toISOString()).toBe('2026-12-02T23:59:59.999Z');
  });

  it('inclui a parcela gravada como meia-noite UTC do dia', () => {
    const { inicio, fim } = intervaloVencimentoHoje(brt('2026-12-02T08:00'));
    const venc = new Date('2026-12-02');
    expect(venc >= inicio && venc <= fim).toBe(true);
  });

  it('diasAFrente estende o fim da faixa', () => {
    const { fim } = intervaloVencimentoHoje(brt('2026-12-02T08:00'), 7);
    expect(fim.toISOString()).toBe('2026-12-09T23:59:59.999Z');
  });
});

describe('calcularEncargosParcela', () => {
  const condicoes = {
    multaAtrasoPercentual: 2,
    jurosAtrasoDiaPercentual: 0.033,
    multaHoraAtrasoTipo: 'FIXO' as const,
    multaHoraAtrasoValor: 0,
    multaHoraAtrasoLimiteVezes: 0,
  };
  const base = { dataVencimento: new Date('2026-12-02'), horaLimite: '18:00', valorPrevisto: 1000, valorPago: 0, condicoes };

  it('no dia do vencimento, antes do limite, não há encargos', () => {
    expect(calcularEncargosParcela({ ...base, agora: brt('2026-12-02T17:00') })).toEqual({
      horasAtraso: 0,
      diasAtraso: 0,
      jurosAtraso: 0,
      valorAtualizado: 1000,
    });
  });

  it('no dia seguinte ao vencimento aplica multa + 1 dia de juros', () => {
    // multa 2% de 1000 = 20; juros 0,033% * 1 dia = 0,33
    expect(calcularEncargosParcela({ ...base, agora: brt('2026-12-03T09:00') })).toEqual({
      horasAtraso: 6,
      diasAtraso: 1,
      jurosAtraso: 20.33,
      valorAtualizado: 1020.33,
    });
  });

  it('soma a multa por hora congelada do dia do vencimento', () => {
    const r = calcularEncargosParcela({
      ...base,
      condicoes: { ...condicoes, multaHoraAtrasoValor: 5, multaHoraAtrasoLimiteVezes: 3 },
      agora: brt('2026-12-04T09:00'),
    });
    // 3 x R$5 (teto) + multa 20 + juros 0,033% * 2 dias = 0,66
    expect(r.jurosAtraso).toBe(35.66);
    expect(r.valorAtualizado).toBe(1035.66);
  });

  it('dá o mesmo resultado em qualquer fuso de servidor (instantes absolutos)', () => {
    const r = calcularEncargosParcela({ ...base, agora: new Date('2026-12-03T12:00:00Z') });
    expect(r.diasAtraso).toBe(1);
  });
});

describe('calcularEncargoHora', () => {
  it('tipo FIXO: soma um valor fixo em reais por hora completada', () => {
    const resultado = calcularEncargoHora({
      saldoDevedor: 300,
      horasAtraso: 3,
      tipo: 'FIXO',
      valor: 15,
      limiteVezes: 5,
    });
    expect(resultado).toEqual({ vezes: 3, encargoHora: 45 });
  });

  it('tipo PERCENTUAL: aplica o percentual sobre o saldo devedor, por hora', () => {
    const resultado = calcularEncargoHora({
      saldoDevedor: 300,
      horasAtraso: 3,
      tipo: 'PERCENTUAL',
      valor: 2,
      limiteVezes: 5,
    });
    expect(resultado).toEqual({ vezes: 3, encargoHora: 18 }); // 300 * 2% * 3
  });

  it('respeita o limite máximo de vezes, mesmo com mais horas decorridas', () => {
    const resultado = calcularEncargoHora({
      saldoDevedor: 300,
      horasAtraso: 8,
      tipo: 'FIXO',
      valor: 15,
      limiteVezes: 5,
    });
    expect(resultado).toEqual({ vezes: 5, encargoHora: 75 });
  });

  it('limiteVezes = 0 desativa a camada inteira (comportamento padrão de pacotes antigos)', () => {
    const resultado = calcularEncargoHora({
      saldoDevedor: 300,
      horasAtraso: 10,
      tipo: 'FIXO',
      valor: 15,
      limiteVezes: 0,
    });
    expect(resultado).toEqual({ vezes: 0, encargoHora: 0 });
  });

  it('saldo devedor zerado não gera encargo mesmo com horas de atraso', () => {
    const resultado = calcularEncargoHora({
      saldoDevedor: 0,
      horasAtraso: 3,
      tipo: 'FIXO',
      valor: 15,
      limiteVezes: 5,
    });
    expect(resultado).toEqual({ vezes: 0, encargoHora: 0 });
  });
});
