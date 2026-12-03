import type { Request } from 'express';
import { describe, expect, it } from 'vitest';
import { carteiraParaNovoCliente, dentroDaCarteira, escopoCarteiraCliente } from './escopoCarteira';
import type { Role } from './papeis';

function req(role: Role, carteiraId: string | null, query: Record<string, string> = {}): Request {
  return { usuario: { sub: 'u1', nome: 'Fulano', role, carteiraId }, query } as unknown as Request;
}

describe('escopo de carteira', () => {
  it('VENDEDOR só enxerga a própria carteira, mesmo pedindo outra na query', () => {
    expect(escopoCarteiraCliente(req('VENDEDOR', 'c1', { carteiraId: 'c2' }))).toEqual({ carteiraId: 'c1' });
    expect(dentroDaCarteira(req('VENDEDOR', 'c1'), 'c1')).toBe(true);
    expect(dentroDaCarteira(req('VENDEDOR', 'c1'), 'c2')).toBe(false);
    expect(dentroDaCarteira(req('VENDEDOR', 'c1'), null)).toBe(false);
  });

  it('VENDEDOR sem carteira não enxerga nada', () => {
    expect(escopoCarteiraCliente(req('VENDEDOR', null))).toEqual({ carteiraId: '__sem_acesso__' });
    expect(dentroDaCarteira(req('VENDEDOR', null), null)).toBe(false);
  });

  it('ADMIN e LIBERACAO enxergam todas as carteiras', () => {
    expect(escopoCarteiraCliente(req('ADMIN', null))).toEqual({});
    expect(escopoCarteiraCliente(req('LIBERACAO', null, { carteiraId: 'c2' }))).toEqual({ carteiraId: 'c2' });
    expect(dentroDaCarteira(req('LIBERACAO', null), 'c9')).toBe(true);
  });
});

describe('carteiraParaNovoCliente', () => {
  it('VENDEDOR e OPERADOR sempre cadastram na própria carteira (ignora o pedido)', () => {
    expect(carteiraParaNovoCliente(req('VENDEDOR', 'c1'), 'c2')).toBe('c1');
    expect(carteiraParaNovoCliente(req('OPERADOR', 'c1'), null)).toBe('c1');
  });

  it('VENDEDOR sem carteira não pode cadastrar (undefined = recusar)', () => {
    expect(carteiraParaNovoCliente(req('VENDEDOR', null), 'c2')).toBeUndefined();
  });

  it('ADMIN e LIBERACAO escolhem a carteira (ou nenhuma)', () => {
    expect(carteiraParaNovoCliente(req('LIBERACAO', null), 'c2')).toBe('c2');
    expect(carteiraParaNovoCliente(req('ADMIN', null), '')).toBeNull();
    expect(carteiraParaNovoCliente(req('ADMIN', null), undefined)).toBeNull();
  });
});
