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

// SIMPLES/COMPOSTO: taxaJuros é % POR PARCELA.
// TOTAL: taxaJuros é % sobre o valor emprestado, cobrado uma vez no contrato
// inteiro (100 = o cliente paga 2x o valor), dividido igualmente nas parcelas.
export type TipoJuros = 'SIMPLES' | 'COMPOSTO' | 'TOTAL';
export type TipoContrato = 'MENSAL' | 'DIARIO';
export type TipoMultaHora = 'FIXO' | 'PERCENTUAL';

export interface DadosCalculoEmprestimo {
  valorLiberado: number;
  taxaJuros: number; // percentual, ex: 5 = 5% (por parcela, ou sobre o total se tipoJuros = TOTAL)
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

  if (tipoJuros === 'TOTAL') {
    // Juros total sobre o valor, independente do número de parcelas: M = C * (1 + i)
    valorTotal = valorLiberado * (1 + taxaJuros / 100);
  } else if (tipoJuros === 'COMPOSTO') {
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

// As funções de cronograma abaixo trabalham com o dia de CALENDÁRIO da data
// (componentes UTC — ver o bloco "Datas de vencimento e fuso horário" mais
// abaixo). Com getDay/setDate locais, num servidor em BRT a data
// "2026-12-07" (00:00 UTC) era lida como domingo 06/12 21:00 e o contrato
// DIARIO pulava a SEGUNDA em vez do domingo.
function adicionarMeses(data: Date, meses: number): Date {
  const resultado = new Date(data);
  const diaOriginal = resultado.getUTCDate();
  resultado.setUTCMonth(resultado.getUTCMonth() + meses);
  // Corrige overflow (ex: 31/jan + 1 mes viraria 3/mar em vez de 28/fev)
  if (resultado.getUTCDate() !== diaOriginal) {
    resultado.setUTCDate(0);
  }
  return resultado;
}

export function ehDomingo(data: Date): boolean {
  return data.getUTCDay() === 0;
}

/**
 * No contrato DIARIO, domingo não é dia de pagamento (regra do negócio: "todos
 * os dias exceto domingo eles pagam"). Se a data cair num domingo, empurra pro
 * dia seguinte (segunda).
 */
export function proximoDiaUtilDiario(data: Date): Date {
  const resultado = new Date(data);
  if (ehDomingo(resultado)) {
    resultado.setUTCDate(resultado.getUTCDate() + 1);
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
    resultado.setUTCDate(resultado.getUTCDate() + 1);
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

// ---------------------------------------------------------------------------
// Datas de vencimento e fuso horário
//
// `dataVencimento` é uma data SEM hora: chega do <input type="date"> do
// frontend como "AAAA-MM-DD" e o `z.coerce.date()` transforma isso em
// meia-noite UTC (ex: "2026-12-02" -> 2026-12-02T00:00:00.000Z). Já o
// horário-limite ("18:00") e a "meia-noite" que separa a multa por hora do
// juros por dia são horários de BRASÍLIA, onde a empresa opera.
//
// Antes, essas contas usavam `setHours()`, que trabalha no fuso do SERVIDOR:
// - servidor em UTC (Docker): o limite das 18:00 virava 15:00 de Brasília e a
//   "meia-noite" virava 21:00 — e, como a tela mostra o vencimento com um dia
//   a menos (02/12 aparece como 01/12 em BRT), na prática o operador via a
//   parcela "vencida ontem" o dia inteiro sem juros nenhum;
// - servidor em BRT (Windows): o vencimento caía às 21:00 do dia ANTERIOR, e
//   o juros por dia já começava no próprio dia do vencimento.
// Agora o dia de calendário é lido dos componentes UTC da data e o horário é
// sempre interpretado em FUSO_HORARIO_NEGOCIO, independente do TZ do servidor.
// ---------------------------------------------------------------------------

export const FUSO_HORARIO_NEGOCIO = process.env.FUSO_HORARIO || 'America/Sao_Paulo';

const MS_HORA = 1000 * 60 * 60;
const MS_DIA = MS_HORA * 24;

/** Diferença (em ms) entre o relógio de `fuso` e UTC naquele instante. Ex: BRT = -3h. */
function deslocamentoFusoMs(instante: Date, fuso: string): number {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: fuso,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(instante);
  const valor = (tipo: string) => Number(partes.find((p) => p.type === tipo)?.value);
  const comoUtc = Date.UTC(valor('year'), valor('month') - 1, valor('day'), valor('hour'), valor('minute'), valor('second'));
  return comoUtc - Math.floor(instante.getTime() / 1000) * 1000;
}

/** Instante real correspondente a "dia D às HH:mm" no relógio de `fuso`. */
function instanteNoFuso(ano: number, mes: number, dia: number, hora: number, minuto: number, fuso: string): Date {
  const comoUtc = Date.UTC(ano, mes, dia, hora, minuto, 0, 0);
  let instante = comoUtc - deslocamentoFusoMs(new Date(comoUtc), fuso);
  // Segunda passada cobre o caso raro de o palpite cair do outro lado de uma
  // troca de horário de verão (o Brasil não tem desde 2019, mas o fuso é configurável).
  const ajuste = deslocamentoFusoMs(new Date(instante), fuso);
  instante = comoUtc - ajuste;
  return new Date(instante);
}

function parseHoraLimite(horaLimite: string): { hora: number; minuto: number } {
  const casou = /^(\d{1,2}):(\d{2})$/.exec((horaLimite || '').trim());
  if (!casou) return { hora: 18, minuto: 0 };
  return { hora: Number(casou[1]), minuto: Number(casou[2]) };
}

/**
 * Momento exato (instante) em que a parcela passa a estar em atraso: o dia de
 * calendário de `dataVencimento` às `horaLimite`, no fuso de negócio.
 */
export function momentoLimiteParcela(
  dataVencimento: Date,
  horaLimite: string,
  fuso: string = FUSO_HORARIO_NEGOCIO,
): Date {
  const { hora, minuto } = parseHoraLimite(horaLimite);
  return instanteNoFuso(
    dataVencimento.getUTCFullYear(),
    dataVencimento.getUTCMonth(),
    dataVencimento.getUTCDate(),
    hora,
    minuto,
    fuso,
  );
}

/** 00:00 (no fuso de negócio) do dia SEGUINTE ao vencimento — início do 1º dia de atraso. */
export function meiaNoiteAposVencimento(dataVencimento: Date, fuso: string = FUSO_HORARIO_NEGOCIO): Date {
  return instanteNoFuso(
    dataVencimento.getUTCFullYear(),
    dataVencimento.getUTCMonth(),
    dataVencimento.getUTCDate() + 1,
    0,
    0,
    fuso,
  );
}

/**
 * 00:00 (no fuso de negócio) do dia de calendário de uma data sem hora
 * (meia-noite UTC, como chega de um <input type="date">). Usado em filtros
 * por período de campos COM hora (ex: dataPagamento), onde "dia 02/12" tem
 * que ir de 02/12 00:00 até 23:59:59 de Brasília — e não de 01/12 21:00 até
 * 02/12 21:00, que é o que a meia-noite UTC significa.
 */
export function inicioDoDiaNegocio(dataSemHora: Date, fuso: string = FUSO_HORARIO_NEGOCIO): Date {
  return instanteNoFuso(
    dataSemHora.getUTCFullYear(),
    dataSemHora.getUTCMonth(),
    dataSemHora.getUTCDate(),
    0,
    0,
    fuso,
  );
}

/** true assim que o horário-limite do dia do vencimento passou (mesmo antes de completar 1 hora). */
export function passouHorarioLimite(
  dataVencimento: Date,
  horaLimite: string,
  agora: Date = new Date(),
  fuso: string = FUSO_HORARIO_NEGOCIO,
): boolean {
  return agora.getTime() > momentoLimiteParcela(dataVencimento, horaLimite, fuso).getTime();
}

/**
 * Faixa de `dataVencimento` que corresponde a "hoje" no fuso de negócio, para
 * filtros do tipo "vence hoje" / "vence nos próximos N dias". Como o
 * vencimento é gravado como meia-noite UTC do dia de calendário, o filtro
 * também precisa ser em meia-noite UTC — `setHours(0,0,0,0)` local deixava de
 * fora as parcelas de hoje num servidor em BRT (e, num servidor em UTC, das
 * 21:00 em diante "hoje" já virava amanhã).
 */
export function intervaloVencimentoHoje(
  agora: Date = new Date(),
  diasAFrente = 0,
  fuso: string = FUSO_HORARIO_NEGOCIO,
): { inicio: Date; fim: Date } {
  const local = new Date(agora.getTime() + deslocamentoFusoMs(agora, fuso));
  const inicio = new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()));
  const fim = new Date(inicio.getTime() + (diasAFrente + 1) * MS_DIA - 1);
  return { inicio, fim };
}

/**
 * Horas completas em atraso NO PRÓPRIO DIA do vencimento: conta a partir do
 * horário-limite até o momento atual, com teto em meia-noite (00:00 do dia
 * seguinte, horário de Brasília) — depois disso, quem passa a contar é
 * calcularDiasAtraso, então o valor aqui fica "congelado" no máximo de horas
 * daquele dia (ex: horário-limite 19:00 → no máximo 5 horas, já que 19h-24h = 5h).
 */
export function calcularHorasAtraso(
  dataVencimento: Date,
  horaLimite: string,
  agora: Date = new Date(),
  fuso: string = FUSO_HORARIO_NEGOCIO,
): number {
  const limite = momentoLimiteParcela(dataVencimento, horaLimite, fuso);
  if (agora.getTime() <= limite.getTime()) return 0;

  const meiaNoite = meiaNoiteAposVencimento(dataVencimento, fuso);
  const fimJanela = Math.min(agora.getTime(), meiaNoite.getTime());
  return Math.max(0, Math.floor((fimJanela - limite.getTime()) / MS_HORA));
}

/**
 * Dias de atraso a partir de MEIA-NOITE (horário de Brasília) do dia do
 * vencimento (não mais a partir do horário-limite): as horas entre o
 * horário-limite e meia-noite são cobradas à parte, por calcularEncargoHora —
 * só depois de meia-noite a parcela entra de fato no regime "por dia de
 * atraso". 00:00 do dia seguinte já conta como 1º dia.
 */
export function calcularDiasAtraso(
  dataVencimento: Date,
  agora: Date = new Date(),
  fuso: string = FUSO_HORARIO_NEGOCIO,
): number {
  const meiaNoite = meiaNoiteAposVencimento(dataVencimento, fuso);
  if (agora.getTime() < meiaNoite.getTime()) return 0;

  return Math.floor((agora.getTime() - meiaNoite.getTime()) / MS_DIA) + 1;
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

export interface CondicoesAtraso {
  multaAtrasoPercentual: number;
  jurosAtrasoDiaPercentual: number;
  multaHoraAtrasoTipo: TipoMultaHora;
  multaHoraAtrasoValor: number;
  multaHoraAtrasoLimiteVezes: number;
}

export interface ResultadoEncargosParcela {
  horasAtraso: number;
  diasAtraso: number;
  jurosAtraso: number;
  valorAtualizado: number;
}

/**
 * Junta as duas camadas (multa por hora do mesmo dia + multa/juros por dia)
 * exatamente como o job de vencimentos faz, para uma parcela num instante
 * `agora`. Usado no registro de pagamento para não aceitar o valor "sem
 * juros" quando o job (que roda a cada 15 min) ainda não atualizou a parcela.
 */
export function calcularEncargosParcela(params: {
  dataVencimento: Date;
  horaLimite: string;
  valorPrevisto: number;
  valorPago: number;
  condicoes: CondicoesAtraso;
  agora?: Date;
}): ResultadoEncargosParcela {
  const { dataVencimento, horaLimite, valorPrevisto, valorPago, condicoes, agora = new Date() } = params;

  const horasAtraso = calcularHorasAtraso(dataVencimento, horaLimite, agora);
  const diasAtraso = calcularDiasAtraso(dataVencimento, agora);
  const saldoDevedor = valorPrevisto - valorPago;

  const { encargoHora } = calcularEncargoHora({
    saldoDevedor,
    horasAtraso,
    tipo: condicoes.multaHoraAtrasoTipo,
    valor: condicoes.multaHoraAtrasoValor,
    limiteVezes: condicoes.multaHoraAtrasoLimiteVezes,
  });

  const { jurosTotal: jurosDia } = calcularJurosAtraso({
    valorOriginal: valorPrevisto,
    saldoDevedor,
    diasAtraso,
    multaAtrasoPercentual: condicoes.multaAtrasoPercentual,
    jurosAtrasoDiaPercentual: condicoes.jurosAtrasoDiaPercentual,
  });

  const jurosAtraso = round2(encargoHora + jurosDia);
  return { horasAtraso, diasAtraso, jurosAtraso, valorAtualizado: round2(valorPrevisto + jurosAtraso) };
}
