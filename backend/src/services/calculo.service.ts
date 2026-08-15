/**
 * Regras de calculo financeiro do emprestimo:
 * - Valor principal + juros = valor total do emprestimo
 * - Valor total dividido pela quantidade de parcelas = valor de cada parcela
 * - Juros de atraso tem duas camadas, na ordem em que passam a valer:
 *   1) Multa por hora, do horário-limite até meia-noite do PRÓPRIO dia do
 *      vencimento (opcional, por pacote/empréstimo — ver calcularEncargoHora).
 *   2) A partir de meia-noite (1º dia de atraso "de verdade"), multa fixa
 *      (uma vez) + juros de mora por dia, sobre o saldo devedor.
 *   O valor acumulado na camada 1 fica congelado e SOMADO ao que a camada 2
 *   passa a gerar dali pra frente — não é substituído.
 *
 * Esses percentuais (taxaJuros, multaAtrasoPercentual, jurosAtrasoDiaPercentual,
 * multaHoraAtraso*) ficam cadastrados por empréstimo (copiados do pacote na
 * criação), então cada operação pode ter condições diferentes.
 */

export type TipoJuros = 'SIMPLES' | 'COMPOSTO';
export type TipoContrato = 'MENSAL' | 'DIARIO';
export type TipoMultaHora = 'FIXO' | 'PERCENTUAL';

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

// Teto de segurança para o valor total de um empréstimo/pacote — bem acima
// de qualquer operação real da empresa, mas evita que uma combinação de
// entrada (em especial juros COMPOSTO com taxa alta e muitas parcelas, que
// cresce exponencialmente) gere um número grande demais para a coluna do
// banco (Decimal(12,2), que suporta até 9.999.999.999,99) e derrube a
// gravação com um erro de banco em vez de uma mensagem clara pro usuário.
export const VALOR_TOTAL_MAXIMO = 99_999_999.99;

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

export function ehDomingo(data: Date): boolean {
  return data.getDay() === 0;
}

/**
 * No contrato DIARIO, domingo não é dia de pagamento (regra do negócio: "todos
 * os dias exceto domingo eles pagam"). Se a data cair num domingo, empurra pro
 * dia seguinte (segunda).
 */
export function proximoDiaUtilDiario(data: Date): Date {
  const resultado = new Date(data);
  if (ehDomingo(resultado)) {
    resultado.setDate(resultado.getDate() + 1);
  }
  return resultado;
}

/**
 * Avança "quantidade" dias de pagamento a partir de dataBase (que já deve ser
 * um dia útil — não-domingo), pulando qualquer domingo pelo caminho. Cada
 * domingo no meio do intervalo empurra o vencimento em mais um dia corrido,
 * então o cronograma inteiro pode ocupar mais dias corridos do que
 * `quantidadeParcelas` quando cruza um ou mais domingos.
 */
export function adicionarDiasUteis(dataBase: Date, quantidade: number): Date {
  const resultado = new Date(dataBase);
  let restante = quantidade;
  while (restante > 0) {
    resultado.setDate(resultado.getDate() + 1);
    if (!ehDomingo(resultado)) {
      restante -= 1;
    }
  }
  return resultado;
}

/**
 * Gera o cronograma de parcelas de um emprestimo, distribuindo o valor total
 * em parcelas a partir da data do primeiro vencimento. Quando `tipoContrato`
 * é MENSAL as parcelas são espaçadas em meses; quando é DIARIO, em dias de
 * pagamento (todo dia corrido, exceto domingo — foco do negócio em
 * empréstimo com pagamento por diária). Em ambos os casos, `horaLimite`
 * (HH:mm) é aplicado a cada parcela — é o horário a partir do qual ela é
 * considerada em atraso. A ultima parcela absorve a diferença de
 * arredondamento para que a soma bata com o valor total.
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

  const primeiroDiaUtil = tipoContrato === 'DIARIO' ? proximoDiaUtilDiario(primeiroVencimento) : primeiroVencimento;

  const parcelas: ParcelaGerada[] = [];
  let somaParcelas = 0;

  for (let i = 0; i < quantidadeParcelas; i++) {
    const ehUltima = i === quantidadeParcelas - 1;
    const valor = ehUltima ? round2(valorTotal - somaParcelas) : valorParcela;
    somaParcelas = round2(somaParcelas + valor);

    let dataVencimento: Date;
    if (tipoContrato === 'DIARIO') {
      dataVencimento = i === 0 ? primeiroDiaUtil : adicionarDiasUteis(primeiroDiaUtil, i);
    } else {
      dataVencimento = adicionarMeses(primeiroVencimento, i);
    }

    parcelas.push({
      numero: i + 1,
      dataVencimento,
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
 * Calcula os encargos de atraso de uma parcela A PARTIR DO 1º DIA de atraso
 * (ou seja, já passada a meia-noite do dia do vencimento — ver
 * calcularDiasAtraso):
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
 *
 * Não inclui a multa por hora do mesmo dia (ver calcularEncargoHora) — quem
 * orquestra os dois juntos é quem chama (o job de vencimentos).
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

/**
 * Horas completas em atraso NO PRÓPRIO DIA do vencimento: conta a partir do
 * horário-limite até o momento atual, com teto em meia-noite (00:00 do dia
 * seguinte) — depois disso, quem passa a contar é calcularDiasAtraso, então
 * o valor aqui fica "congelado" no máximo de horas daquele dia (ex:
 * horário-limite 19:00 → no máximo 5 horas, já que 19h-24h = 5h).
 */
export function calcularHorasAtraso(dataVencimento: Date, horaLimite: string, agora: Date = new Date()): number {
  const [h, m] = horaLimite.split(':').map(Number);
  const limite = new Date(dataVencimento);
  limite.setHours(h ?? 18, m ?? 0, 0, 0);

  if (agora <= limite) return 0;

  const meiaNoite = new Date(dataVencimento);
  meiaNoite.setHours(24, 0, 0, 0); // 00:00 do dia seguinte ao vencimento

  const fimJanela = agora < meiaNoite ? agora : meiaNoite;
  const diffMs = fimJanela.getTime() - limite.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60));
}

/**
 * Dias completos de atraso a partir de MEIA-NOITE do dia do vencimento (não
 * mais a partir do horário-limite): as horas entre o horário-limite e meia-
 * noite são cobradas à parte, por calcularEncargoHora — só depois de meia-
 * noite a parcela entra de fato no regime "por dia de atraso".
 */
export function calcularDiasAtraso(dataVencimento: Date, agora: Date = new Date()): number {
  const meiaNoite = new Date(dataVencimento);
  meiaNoite.setHours(24, 0, 0, 0); // 00:00 do dia seguinte ao vencimento

  if (agora < meiaNoite) return 0;

  const diffMs = agora.getTime() - meiaNoite.getTime();
  return Math.floor(diffMs / (1000 * 60 * 60 * 24)) + 1;
}

export interface ResultadoEncargoHora {
  vezes: number;
  encargoHora: number;
}

/**
 * Multa por hora de atraso NO MESMO DIA do vencimento (entre o horário-
 * limite e meia-noite): soma `valor` a cada hora completa, até no máximo
 * `limiteVezes` vezes — fixo em reais por hora (tipo FIXO) ou percentual do
 * saldo devedor por hora (tipo PERCENTUAL). `limiteVezes` (ou `valor`) igual
 * a zero desativa essa camada inteira (comportamento antigo, sem multa por
 * hora — é o default de pacotes/empréstimos já existentes).
 */
export function calcularEncargoHora(params: {
  saldoDevedor: number;
  horasAtraso: number;
  tipo: TipoMultaHora;
  valor: number;
  limiteVezes: number;
}): ResultadoEncargoHora {
  const { saldoDevedor, horasAtraso, tipo, valor, limiteVezes } = params;

  if (limiteVezes <= 0 || valor <= 0 || horasAtraso <= 0 || saldoDevedor <= 0) {
    return { vezes: 0, encargoHora: 0 };
  }

  const vezes = Math.min(horasAtraso, limiteVezes);
  const encargoHora = tipo === 'FIXO' ? round2(valor * vezes) : round2(saldoDevedor * (valor / 100) * vezes);

  return { vezes, encargoHora };
}
