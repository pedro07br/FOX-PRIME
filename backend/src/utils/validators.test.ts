import { describe, expect, it } from 'vitest';
import { validarCPF } from './validators';

describe('validarCPF', () => {
  it('aceita CPF válido, com ou sem pontuação', () => {
    expect(validarCPF('111.444.777-35')).toBe(true);
    expect(validarCPF('11144477735')).toBe(true);
    expect(validarCPF('123.456.789-09')).toBe(true);
    expect(validarCPF('12345678909')).toBe(true);
  });

  it('rejeita dígitos verificadores incorretos', () => {
    expect(validarCPF('111.444.777-36')).toBe(false);
    expect(validarCPF('123.456.789-00')).toBe(false);
  });

  it('rejeita sequências com todos os dígitos iguais (passariam no cálculo, mas não são CPFs reais)', () => {
    expect(validarCPF('000.000.000-00')).toBe(false);
    expect(validarCPF('111.111.111-11')).toBe(false);
    expect(validarCPF('99999999999')).toBe(false);
  });

  it('rejeita tamanho incorreto', () => {
    expect(validarCPF('123456789')).toBe(false);
    expect(validarCPF('123456789012')).toBe(false);
    expect(validarCPF('')).toBe(false);
  });

  it('rejeita texto sem dígitos suficientes (o antigo schema só checava min(11) caracteres, aceitando isso)', () => {
    expect(validarCPF('abcdefghijk')).toBe(false);
  });
});
