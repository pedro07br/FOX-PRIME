import { describe, expect, it } from 'vitest';
import { detectarAlteracoes, normalizarValorCampo } from './clienteAlteracao.service';

describe('normalizarValorCampo', () => {
  it('trata vazio, nulo e indefinido como null', () => {
    expect(normalizarValorCampo('')).toBeNull();
    expect(normalizarValorCampo('   ')).toBeNull();
    expect(normalizarValorCampo(null)).toBeNull();
    expect(normalizarValorCampo(undefined)).toBeNull();
  });

  it('formata datas como AAAA-MM-DD', () => {
    expect(normalizarValorCampo(new Date('1990-05-20T00:00:00.000Z'))).toBe('1990-05-20');
  });

  it('preserva zeros à esquerda (CEP)', () => {
    expect(normalizarValorCampo('01310-100')).toBe('01310-100');
  });
});

describe('detectarAlteracoes', () => {
  const atual = {
    nomeCompleto: 'Maria da Silva',
    cpf: '529.982.247-25',
    endereco: 'Rua A',
    numero: '10',
    complemento: null,
    renda: '1500.00',
    dataNascimento: new Date('1990-05-20T00:00:00.000Z'),
    veiculo: null,
    carteiraId: 'c1',
  };

  it('não acusa nada quando o formulário volta igual', () => {
    expect(
      detectarAlteracoes(atual, {
        nomeCompleto: 'Maria da Silva',
        cpf: '529.982.247-25',
        endereco: 'Rua A',
        numero: '10',
        complemento: '',
        renda: 1500,
        dataNascimento: new Date('1990-05-20T00:00:00.000Z'),
        veiculo: null,
      }),
    ).toEqual([]);
  });

  it('lista só os campos que mudaram, com antes e depois', () => {
    expect(
      detectarAlteracoes(atual, {
        nomeCompleto: 'Maria da Silva',
        endereco: 'Rua B',
        numero: '200',
        veiculo: 'Gol prata ABC1D23',
      }),
    ).toEqual([
      { campo: 'endereco', antes: 'Rua A', depois: 'Rua B' },
      { campo: 'numero', antes: '10', depois: '200' },
      { campo: 'veiculo', antes: null, depois: 'Gol prata ABC1D23' },
    ]);
  });

  it('detecta quando um campo é apagado', () => {
    expect(detectarAlteracoes(atual, { endereco: null })).toEqual([
      { campo: 'endereco', antes: 'Rua A', depois: null },
    ]);
  });

  it('ignora campos não enviados e campos fora do cadastro', () => {
    expect(detectarAlteracoes(atual, { endereco: undefined, motivoAlteracao: 'x', id: 'y' })).toEqual([]);
  });
});

describe('detectarAlteracoes — documentos só com pontuação diferente', () => {
  it('não conta como alteração reformatar CPF/telefone/RG/CEP', () => {
    const atual = { cpf: '11144477735', telefone: '21 98393-2593', rg: '12.345.678-x', cep: '01310100' };
    const novos = { cpf: '111.444.777-35', telefone: '(21) 98393-2593', rg: '12345678X', cep: '01310-100' };
    expect(detectarAlteracoes(atual, novos)).toEqual([]);
  });

  it('conta quando o número muda de verdade', () => {
    const alteracoes = detectarAlteracoes({ telefone: '21 98393-2593' }, { telefone: '(21) 98393-2594' });
    expect(alteracoes.map((a) => a.campo)).toEqual(['telefone']);
  });
});
