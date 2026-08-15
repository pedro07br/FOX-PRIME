import { describe, expect, it } from 'vitest';
import {
  calcularDiasAtraso,
  calcularJurosAtraso,
  calcularValorTotalEmprestimo,
  gerarCronogramaParcelas,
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
      primeiroVencimento: new Date(2026, 0, 31),
      horaLimite: '18:00',
      tipoContrato: 'MENSAL',
    });

    expect(parcelas).toHaveLength(3);
    expect(parcelas[0].dataVencimento).toEqual(new Date(2026, 0, 31));
    expect(parcelas[1].dataVencimento).toEqual(new Date(2026, 1, 28));
    expect(parcelas[2].dataVencimento).toEqual(new Date(2026, 2, 31));
  });

  it('contrato DIARIO espaça as parcelas em dias corridos, cruzando mês normalmente', () => {
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 100,
      valorTotal: 300,
      primeiroVencimento: new Date(2026, 0, 30),
      horaLimite: '18:00',
      tipoContrato: 'DIARIO',
    });

    expect(parcelas[0].dataVencimento).toEqual(new Date(2026, 0, 30));
    expect(parcelas[1].dataVencimento).toEqual(new Date(2026, 0, 31));
    expect(parcelas[2].dataVencimento).toEqual(new Date(2026, 1, 1));
  });

  it('a última parcela absorve a diferença de arredondamento — a soma bate exatamente com o valor total', () => {
    // 1000 / 3 = 333.333... -> parcela de 333.33, mas 3x333.33 = 999.99 (falta 0.01)
    const parcelas = gerarCronogramaParcelas({
      quantidadeParcelas: 3,
      valorParcela: 333.33,
      valorTotal: 1000,
      primeiroVencimento: new Date(2026, 0, 1),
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
      primeiroVencimento: new Date(2026, 5, 1),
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
      primeiroVencimento: new Date(2026, 0, 15),
      horaLimite: '18:00',
    });
    expect(parcelas[1].dataVencimento).toEqual(new Date(2026, 1, 15));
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

describe('calcularDiasAtraso', () => {
  const dataVencimento = new Date(2026, 0, 10);

  it('antes do horário limite, ainda não está em atraso', () => {
    const agora = new Date(2026, 0, 10, 17, 59);
    expect(calcularDiasAtraso(dataVencimento, '18:00', agora)).toBe(0);
  });

  it('exatamente no horário limite, ainda não conta como atraso', () => {
    const agora = new Date(2026, 0, 10, 18, 0, 0, 0);
    expect(calcularDiasAtraso(dataVencimento, '18:00', agora)).toBe(0);
  });

  it('um minuto após o horário limite já conta 1 dia de atraso (regra do negócio: atraso conta imediatamente)', () => {
    const agora = new Date(2026, 0, 10, 18, 1);
    expect(calcularDiasAtraso(dataVencimento, '18:00', agora)).toBe(1);
  });

  it('exatamente 2 dias corridos após o limite conta 3 dias de atraso', () => {
    const agora = new Date(2026, 0, 12, 18, 0, 0, 0);
    expect(calcularDiasAtraso(dataVencimento, '18:00', agora)).toBe(3);
  });

  it('um minuto antes de completar mais um dia não soma o dia ainda incompleto', () => {
    const agora = new Date(2026, 0, 12, 17, 59);
    expect(calcularDiasAtraso(dataVencimento, '18:00', agora)).toBe(2);
  });
});
