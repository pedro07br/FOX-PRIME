/**
 * Validação de CPF (dígitos verificadores), não só o tamanho da string.
 *
 * Antes disso, o schema de cliente só exigia `min(11)` caracteres — qualquer
 * string com 11+ caracteres passava (incluindo, por exemplo, 11 letras
 * quaisquer), então CPFs claramente inválidos podiam ser salvos. Como é um
 * campo com peso legal/de cobrança, vale validar de verdade.
 */
export function validarCPF(valor: string): boolean {
  const cpf = valor.replace(/\D/g, '');

  if (cpf.length !== 11) return false;
  // Sequências com todos os dígitos iguais (000.000.000-00, 111.111.111-11...)
  // passariam no cálculo do dígito verificador, mas não são CPFs reais.
  if (/^(\d)\1{10}$/.test(cpf)) return false;

  const digitos = cpf.split('').map(Number);

  const calcularDigitoVerificador = (base: number[]): number => {
    let soma = 0;
    let peso = base.length + 1;
    for (const d of base) {
      soma += d * peso;
      peso -= 1;
    }
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };

  const dv1 = calcularDigitoVerificador(digitos.slice(0, 9));
  if (dv1 !== digitos[9]) return false;

  const dv2 = calcularDigitoVerificador(digitos.slice(0, 10));
  if (dv2 !== digitos[10]) return false;

  return true;
}

// ---------------------------------------------------------------------------
// Normalização dos documentos/contatos do cadastro de cliente.
//
// O formulário já aplica máscara, mas o backend não confia nisso: valida de
// novo e grava SEMPRE no mesmo formato, independente de como chegou
// ("11144477735", "111.444.777-35", " 111 444 777 35 "...). Assim a busca,
// a exibição e o histórico de alterações não dependem de quem digitou.
// ---------------------------------------------------------------------------

/** Só pontuação/espaço é aceita além dos dígitos — letras invalidam. */
const SO_DIGITOS_E_PONTUACAO = /^[\d\s.\-/()+]*$/;

export function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

/** CPF completo e válido, sem letras no meio. */
export function cpfValidoEstrito(valor: string): boolean {
  return SO_DIGITOS_E_PONTUACAO.test(valor) && validarCPF(valor);
}

/** "11144477735" → "111.444.777-35" (assume CPF já validado). */
export function formatarCPF(valor: string): string {
  const d = apenasDigitos(valor);
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9, 11)}`;
}

/**
 * RG: o formato muda de estado pra estado (7 a 9 dígitos é o comum, alguns
 * chegam a 13), então não há dígito verificador nacional pra conferir. A
 * regra é: só números, aceitando um "X" no final — alguns estados (SP, por
 * exemplo) usam X como dígito verificador. Pontos, traço e espaços são
 * ignorados.
 */
export function normalizarRG(valor: string): string {
  return valor.replace(/[\s.\-/]/g, '').toUpperCase();
}

export function validarRG(valor: string): boolean {
  return /^\d{5,13}X?$/.test(normalizarRG(valor));
}

/** Telefone brasileiro com DDD: 10 dígitos (fixo) ou 11 (celular). Aceita +55 na frente. */
function digitosTelefone(valor: string): string {
  const d = apenasDigitos(valor);
  return (d.length === 12 || d.length === 13) && d.startsWith('55') ? d.slice(2) : d;
}

export function validarTelefone(valor: string): boolean {
  if (!SO_DIGITOS_E_PONTUACAO.test(valor)) return false;
  const d = digitosTelefone(valor);
  if (d.length !== 10 && d.length !== 11) return false;
  // DDD não começa com 0, e celular (11 dígitos) começa com 9.
  if (d[0] === '0') return false;
  if (d.length === 11 && d[2] !== '9') return false;
  return true;
}

/** "21983932593" → "(21) 98393-2593"; "2133334444" → "(21) 3333-4444". */
export function formatarTelefone(valor: string): string {
  const d = digitosTelefone(valor);
  const meio = d.length === 11 ? 7 : 6;
  return `(${d.slice(0, 2)}) ${d.slice(2, meio)}-${d.slice(meio)}`;
}

export function validarCEP(valor: string): boolean {
  return SO_DIGITOS_E_PONTUACAO.test(valor) && apenasDigitos(valor).length === 8;
}

export function formatarCEP(valor: string): string {
  const d = apenasDigitos(valor);
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}
