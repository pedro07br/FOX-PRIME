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
