/**
 * Regras de calculo financeiro do emprestimo:
 * - Valor principal + juros = valor total do emprestimo
 * - Valor total dividido pela quantidade de parcelas = valor de cada parcela
 * - Juros de atraso = multa fixa (uma vez) + juros de mora por dia de atraso
 *
 * Esses percentuais (taxaJuros, multaAtrasoPercentual, jurosAtrasoDiaPercentual)
 * ficam cadastrados por emprestimo, então cada operação pode ter condições diferentes.
 */

export type TipoJuros = 'SIMPLES' | 'COMPOSTO';
export type TipoContrato = 'MENSAL' | 'DIARIO';

export interface DadosCalculoEmprestimo {
  valorLiberado: number;
  taxaJuros: number; // percentual, ex: 5 = 5%
  tipoJuros: TipoJuros;
  quantidadeParcelas: number;
}

export interface ResultadoCalculoEmprestimo {
  valorJuros: number;
  valorTotal: number;
  valorParcela: number;
}

export function round2(valor: number): number {
  return Math.round((valor + Number.EPSILON) * 100) / 100;
}

export function calcularValorTotalEmprestimo(
  dados: DadosCalculoEmprestimo,
): ResultadoCalculoEmprestimo {
  const { valorLiberado, taxaJuros, tipoJuros, quantidadeParcelas } = dados;

  if (quantidadeParcelas <= 0) {
    throw new Error('Quantidade de parcelas deve ser maior que zero.');
  }

  let valorTotal: number;

  if (tipoJuros === 'COMPOSTO') {
    // Juros compostos ao longo das parcelas: M = C * (1 + i)^n
    valorTotal = valorLiberado * Math.pow(1 + taxaJuros / 100, quantidadeParcelas);
  } else {
    // Juros simples: M = C * (1 + i * n)
    valorTotal = valorLiberado * (1 + (taxaJuros / 100) * quantidadeParcelas);
  }

  valorTotal = round2(valorTotal);
  const valorJuros = round2(valorTotal - valorLiberado);
  const valorParcela = round2(valorTotal / quantidadeParcelas);

  return { valorJuros, valorTotal, valorParcela };
}

export interface ParcelaGerada {
  numero: number;
  dataVencimento: Date;
  horaLimite: string;
  valorPrevisto: number;
  valorAtualizado: number;
}

function adicionarMeses(data: Date, meses: number): Date {
  const resultado = new Date(data);
  const diaOriginal = resultado.getDate();
  resultado.setMonth(resultado.getMonth() + meses);
  // Corrige overflow (ex: 31/jan + 1 mes viraria 3/mar em vez de 28/fev)
  if (resultado.getDate() !== diaOriginal) {
    resultado.setDate(0);
  }
  return resultado;
}

function adicionarDias(data: Date, dias: number): Date {
  const resultado = new Date(data);
  resultado.setDate(resultado.getDate() + dias);
  return resultado;
}

/**
 * Gera o cronograma de parcelas de um emprestimo, distribuindo o valor total
 * em parcelas a partir da data do primeiro vencimento. Quando `tipoContrato`
 * é MENSAL as parcelas são espaçadas em meses; quando é DIARIO, em dias
 * corridos (foco do negócio em empréstimo com pagamento por diária). Em
 * ambos os casos, `horaLimite` (HH:mm) é aplicado a cada parcela — é o
 * horário a partir do qual ela é considerada em atraso e passa a render
 * juros. A ultima parcela absorve a diferença de arredondamento para que a
 * soma bata com o valor total.
 */
export function gerarCronogramaParcelas(params: {
  quantidadeParcelas: number;
  valorParcela: number;
  valorTotal: number;
  primeiroVencimento: Date;
  horaLimite: string;
  tipoContrato?: TipoContrato;
}): ParcelaGerada[] {
  const {
    quantidadeParcelas,
    valorParcela,
    valorTotal,
    primeiroVencimento,
    horaLimite,
    tipoContrato = 'MENSAL',
  } = params;

  const parcelas: ParcelaGerada[] = [];
  let somaParcelas = 0;

  for (let i = 0; i < quantidadeParcelas; i++) {
    const ehUltima = i === quantidadeParcelas - 1;
    const valor = ehUltima ? round2(valorTotal - somaParcelas) : valorParcela;
    somaParcelas = round2(somaParcelas + valor);

    parcelas.push({
      numero: i + 1,
      dataVencimento:
        tipoContrato === 'DIARIO' ? adicionarDias(primeiroVencimento, i) : adicionarMeses(primeiroVencimento, i),
      horaLimite,
      valorPrevisto: valor,
      valorAtualizado: valor,
    });
  }

  return parcelas;
}

export interface ResultadoJurosAtraso {
  multa: number;
  jurosMora: number;
  jurosTotal: number;
  valorAtualizado: number;
}

/**
 * Calcula os encargos de atraso de uma parcela:
 * - multa fixa aplicada uma unica vez, a partir do 1o dia de atraso
 * - juros de mora proporcional aos dias de atraso
 *
 * Importante: multa e juros incidem sobre o SALDO DEVEDOR (o que ainda
 * falta pagar), não sobre o valor original da parcela. Isso evita cobrar
 * encargos sobre uma parte que o cliente já pagou (parcela com pagamento
 * parcial que atrasou o restante). O valor final atualizado, porém, continua
 * sendo o valor original da parcela + os encargos — para que `valorPago`
 * acumulado possa ser comparado diretamente contra `valorAtualizado` no
 * restante do sistema.
 */
export function calcularJurosAtraso(params: {
  valorOriginal: number;
  saldoDevedor: number;
  diasAtraso: number;
  multaAtrasoPercentual: number;
  jurosAtrasoDiaPercentual: number;
}): ResultadoJurosAtraso {
  const { valorOriginal, saldoDevedor, diasAtraso, multaAtrasoPercentual, jurosAtrasoDiaPercentual } = params;

  if (diasAtraso <= 0 || saldoDevedor <= 0) {
    return { multa: 0, jurosMora: 0, jurosTotal: 0, valorAtualizado: round2(valorOriginal) };
  }

  const multa = round2(saldoDevedor * (multaAtrasoPercentual / 100));
  const jurosMora = round2(saldoDevedor * (jurosAtrasoDiaPercentual / 100) * diasAtraso);
  const jurosTotal = round2(multa + jurosMora);
  const valorAtualizado = round2(valorOriginal + jurosTotal);

  return { multa, jurosMora, jurosTotal, valorAtualizado };
}

export function calcularDiasAtraso(dataVencimento: Date, horaLimite: string, agora: Date = new Date()): number {
  const [h, m] = horaLimite.split(':').map(Number);
  const limite = new Date(dataVencimento);
  limite.setHours(h ?? 18, m ?? 0, 0, 0);

  if (agora <= limite) return 0;

  const diffMs = agora.getTime() - limite.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
}
