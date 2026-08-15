import crypto from 'crypto';
import { env } from '../config/env';

/**
 * Criptografia de campos sensíveis (CPF, e-mail, telefone, endereço...) para
 * proteger os dados em repouso no banco — mesmo que o banco seja
 * comprometido/vazado, os valores não ficam legíveis sem ENCRYPTION_KEY.
 *
 * AES-256-GCM: cifra autenticada (detecta se o valor foi alterado), com um
 * IV (vetor de inicialização) aleatório por valor — então cifrar o mesmo CPF
 * duas vezes gera textos cifrados diferentes (bom para confidencialidade,
 * mas por isso não dá para usar `WHERE cpf = ...` diretamente no banco).
 *
 * Para os campos que precisam continuar buscáveis/únicos (CPF, e-mail,
 * telefone), ver `hashParaBusca` abaixo: um HMAC determinístico, guardado
 * numa coluna extra (`cpfHash`, `emailHash`...), usado só para localizar o
 * registro — o valor real fica sempre no campo cifrado.
 */

const ALGORITMO = 'aes-256-gcm';
const TAMANHO_IV = 12; // recomendado para GCM

function chaveCriptografia(): Buffer {
  return Buffer.from(env.ENCRYPTION_KEY, 'hex');
}

function chaveHash(): Buffer {
  return Buffer.from(env.HASH_KEY, 'hex');
}

/** Cifra um texto. Retorna `iv:authTag:conteúdo` em base64, ou null se a entrada for vazia. */
export function criptografar(texto: string | null | undefined): string | null {
  if (texto === null || texto === undefined || texto === '') return null;

  const iv = crypto.randomBytes(TAMANHO_IV);
  const cipher = crypto.createCipheriv(ALGORITMO, chaveCriptografia(), iv);
  const cifrado = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();

  return `${iv.toString('base64')}:${authTag.toString('base64')}:${cifrado.toString('base64')}`;
}

/** Decifra um valor gerado por `criptografar`. Retorna null se a entrada for vazia. */
export function descriptografar(valorCifrado: string | null | undefined): string | null {
  if (valorCifrado === null || valorCifrado === undefined || valorCifrado === '') return null;

  const partes = valorCifrado.split(':');
  if (partes.length !== 3) {
    // Valor não está no formato esperado — evita quebrar a aplicação
    // inteira por causa de um registro corrompido/legado; melhor logar e
    // devolver algo visível do que derrubar a requisição.
    console.error('[CRIPTOGRAFIA] Valor em formato inesperado ao decifrar.');
    return '[valor ilegível]';
  }

  const [ivB64, tagB64, dadosB64] = partes;

  try {
    const iv = Buffer.from(ivB64, 'base64');
    const authTag = Buffer.from(tagB64, 'base64');
    const dados = Buffer.from(dadosB64, 'base64');

    const decipher = crypto.createDecipheriv(ALGORITMO, chaveCriptografia(), iv);
    decipher.setAuthTag(authTag);

    const decifrado = Buffer.concat([decipher.update(dados), decipher.final()]);
    return decifrado.toString('utf8');
  } catch (err) {
    console.error('[CRIPTOGRAFIA] Falha ao decifrar valor (chave incorreta ou dado corrompido).', err);
    return '[valor ilegível]';
  }
}

/** HMAC-SHA256 determinístico — usado como índice de busca/unicidade para campos cifrados. */
export function hashParaBusca(valorNormalizado: string): string {
  return crypto.createHmac('sha256', chaveHash()).update(valorNormalizado).digest('hex');
}

/** Remove tudo que não for dígito (usado para normalizar CPF/telefone antes de hashear). */
export function apenasDigitos(valor: string): string {
  return valor.replace(/\D/g, '');
}

/** Normaliza e-mail antes de hashear (mesmo endereço com maiúsculas/espaços deve bater). */
export function normalizarEmail(valor: string): string {
  return valor.trim().toLowerCase();
}
