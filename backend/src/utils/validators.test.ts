import { describe, expect, it } from 'vitest';
import {
  cpfValidoEstrito,
  formatarCEP,
  formatarCPF,
  formatarTelefone,
  normalizarRG,
  validarCEP,
  validarCPF,
  validarRG,
  validarTelefone,
} from './validators';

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

describe('cpfValidoEstrito / formatarCPF', () => {
  it('rejeita CPF válido com letras no meio', () => {
    expect(cpfValidoEstrito('111.444.777-35')).toBe(true);
    expect(cpfValidoEstrito('111444777a35')).toBe(false);
    expect(cpfValidoEstrito('122222222213eqf')).toBe(false);
  });
  it('formata sempre como 000.000.000-00', () => {
    expect(formatarCPF('11144477735')).toBe('111.444.777-35');
    expect(formatarCPF(' 111 444 777 35 ')).toBe('111.444.777-35');
  });
});

describe('RG', () => {
  it('aceita só números, com X opcional no final', () => {
    expect(validarRG('12.345.678-9')).toBe(true);
    expect(validarRG('12.345.678-x')).toBe(true);
    expect(validarRG('1234567')).toBe(true);
    expect(validarRG('MG-12.345.678')).toBe(false);
    expect(validarRG('12a45678')).toBe(false);
    expect(validarRG('123')).toBe(false);
  });
  it('grava sem pontuação e com X maiúsculo', () => {
    expect(normalizarRG('12.345.678-x')).toBe('12345678X');
  });
});

describe('telefone', () => {
  it('aceita fixo e celular com DDD, com ou sem +55', () => {
    expect(validarTelefone('21 98393-2593')).toBe(true);
    expect(validarTelefone('(21) 3333-4444')).toBe(true);
    expect(validarTelefone('+55 21 98393-2593')).toBe(true);
  });
  it('rejeita sem DDD, com letras ou celular sem o 9', () => {
    expect(validarTelefone('98393-2593')).toBe(false);
    expect(validarTelefone('21 9839a-2593')).toBe(false);
    expect(validarTelefone('21 88393-2593')).toBe(false);
  });
  it('formata como (00) 00000-0000 ou (00) 0000-0000', () => {
    expect(formatarTelefone('21983932593')).toBe('(21) 98393-2593');
    expect(formatarTelefone('2133334444')).toBe('(21) 3333-4444');
    expect(formatarTelefone('+55 21 98393-2593')).toBe('(21) 98393-2593');
  });
});

describe('CEP', () => {
  it('valida e formata', () => {
    expect(validarCEP('01310100')).toBe(true);
    expect(validarCEP('01310-10')).toBe(false);
    expect(formatarCEP('01310100')).toBe('01310-100');
  });
});
