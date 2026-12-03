/**
 * Máscaras e validações dos campos de cadastro de cliente (CPF, RG,
 * telefone, CEP). O backend valida de novo as mesmas regras (ver
 * backend/src/utils/validators.ts) — aqui é pra quem cadastra ver o erro na
 * hora, sem precisar clicar em Salvar.
 */

export function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

/** Aplica 000.000.000-00 enquanto digita; letras são descartadas. */
export function mascaraCPF(valor: string): string {
  const d = apenasDigitos(valor).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
}

/** Confere os dois dígitos verificadores do CPF. */
export function cpfValido(valor: string): boolean {
  const cpf = apenasDigitos(valor);
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;
  const digitos = cpf.split('').map(Number);
  const dv = (base: number[]) => {
    const soma = base.reduce((acc, d, i) => acc + d * (base.length + 1 - i), 0);
    const resto = soma % 11;
    return resto < 2 ? 0 : 11 - resto;
  };
  return dv(digitos.slice(0, 9)) === digitos[9] && dv(digitos.slice(0, 10)) === digitos[10];
}

/**
 * RG: só números, com um X opcional no final (alguns estados, como SP,
 * usam X como dígito verificador). Qualquer outra letra é descartada.
 */
export function mascaraRG(valor: string): string {
  const limpo = valor.toUpperCase().replace(/[^0-9X]/g, '');
  const numeros = limpo.replace(/X/g, '').slice(0, 13);
  const terminaComX = limpo.endsWith('X') && numeros.length > 0;
  return numeros + (terminaComX ? 'X' : '');
}

export function rgValido(valor: string): boolean {
  return /^\d{5,13}X?$/.test(valor);
}

/** (00) 0000-0000 pra fixo e (00) 00000-0000 pra celular. */
export function mascaraTelefone(valor: string): string {
  let d = apenasDigitos(valor);
  // Quem cola "+55 21 9..." não precisa apagar o 55 na mão.
  if (d.length > 11 && d.startsWith('55')) d = d.slice(2);
  d = d.slice(0, 11);
  if (d.length === 0) return '';
  if (d.length <= 2) return `(${d}`;
  const meio = d.length === 11 ? 7 : 6;
  if (d.length <= meio) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, meio)}-${d.slice(meio)}`;
}

export function telefoneValido(valor: string): boolean {
  const d = apenasDigitos(valor);
  if (d.length !== 10 && d.length !== 11) return false;
  if (d[0] === '0') return false;
  if (d.length === 11 && d[2] !== '9') return false;
  return true;
}

export function mascaraCEP(valor: string): string {
  const d = apenasDigitos(valor).slice(0, 8);
  return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
}

export function emailValido(valor: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(valor.trim());
}
