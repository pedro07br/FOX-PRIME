import {
  apenasDigitos,
  criptografar,
  descriptografar,
  hashParaBusca,
} from '../utils/crypto';

/**
 * Ponte entre os dados "de negócio" (o que os controllers recebem do
 * frontend e devolvem pra ele) e o que fica gravado no banco (cifrado).
 *
 * Fora daqui, o resto do sistema nunca precisa saber que esses campos são
 * criptografados — controllers chamam `prepararClienteParaSalvar` antes de
 * gravar e `descriptografarCliente`/`descriptografarCamposCliente` depois de
 * ler, e trabalham com os valores normais (string) no meio do caminho.
 */

interface DadosClienteEntrada {
  cpf?: string;
  rg?: string | null;
  dataNascimento?: Date | null;
  telefone?: string | null;
  whatsapp?: string | null;
  email?: string | null;
  cep?: string | null;
  endereco?: string | null;
  numero?: string | null;
  complemento?: string | null;
  renda?: number | null;
  observacoes?: string | null;
  veiculo?: string | null;
  [chave: string]: unknown;
}

/**
 * Recebe os dados validados pelo zod (criação ou atualização parcial) e
 * retorna o objeto pronto para `prisma.cliente.create/update`, com os
 * campos sensíveis já cifrados e os hashes de busca calculados.
 *
 * Só transforma os campos que efetivamente vieram em `dados` — assim
 * funciona tanto para criação (tudo) quanto atualização parcial (só o que
 * foi enviado), sem sobrescrever com null o que não foi tocado.
 */
export function prepararClienteParaSalvar(dados: DadosClienteEntrada): Record<string, unknown> {
  const resultado: Record<string, unknown> = { ...dados };

  if ('cpf' in dados && dados.cpf !== undefined) {
    resultado.cpf = criptografar(dados.cpf);
    resultado.cpfHash = hashParaBusca(apenasDigitos(dados.cpf));
  }

  if ('telefone' in dados) {
    resultado.telefone = criptografar(dados.telefone ?? null);
    resultado.telefoneHash = dados.telefone ? hashParaBusca(apenasDigitos(dados.telefone)) : null;
  }

  if ('rg' in dados) resultado.rg = criptografar(dados.rg ?? null);
  if ('whatsapp' in dados) resultado.whatsapp = criptografar(dados.whatsapp ?? null);
  if ('email' in dados) resultado.email = criptografar(dados.email ?? null);
  if ('cep' in dados) resultado.cep = criptografar(dados.cep ?? null);
  if ('endereco' in dados) resultado.endereco = criptografar(dados.endereco ?? null);
  if ('numero' in dados) resultado.numero = criptografar(dados.numero ?? null);
  if ('complemento' in dados) resultado.complemento = criptografar(dados.complemento ?? null);
  if ('observacoes' in dados) resultado.observacoes = criptografar(dados.observacoes ?? null);
  if ('veiculo' in dados) resultado.veiculo = criptografar(dados.veiculo ?? null);

  if ('dataNascimento' in dados) {
    resultado.dataNascimento = dados.dataNascimento ? criptografar(dados.dataNascimento.toISOString()) : null;
  }

  if ('renda' in dados) {
    resultado.renda =
      dados.renda !== null && dados.renda !== undefined ? criptografar(String(dados.renda)) : null;
  }

  return resultado;
}

const CAMPOS_CIFRADOS_SIMPLES = [
  'cpf',
  'rg',
  'telefone',
  'whatsapp',
  'email',
  'cep',
  'endereco',
  'numero',
  'complemento',
  'observacoes',
  'veiculo',
] as const;

/**
 * Decifra um registro de Cliente vindo do banco, devolvendo um objeto com a
 * mesma forma (mesmos nomes de campo) só que com os valores legíveis — o
 * resto do código (frontend incluso) não precisa saber que por baixo existe
 * criptografia.
 */
export function descriptografarCliente<T extends Record<string, unknown>>(cliente: T): T {
  const resultado: Record<string, unknown> = { ...cliente };

  for (const campo of CAMPOS_CIFRADOS_SIMPLES) {
    if (campo in cliente) {
      resultado[campo] = descriptografar(cliente[campo] as string | null);
    }
  }

  if ('dataNascimento' in cliente) {
    const decifrado = descriptografar(cliente.dataNascimento as string | null);
    resultado.dataNascimento = decifrado ? new Date(decifrado) : null;
  }

  if ('renda' in cliente) {
    const decifrado = descriptografar(cliente.renda as string | null);
    resultado.renda = decifrado ?? null;
  }

  // cpfHash/telefoneHash são detalhe interno de implementação — não expor na API.
  delete resultado.cpfHash;
  delete resultado.telefoneHash;

  return resultado as T;
}

/** Calcula o hash de busca para um termo livre (usado na tela de listagem/busca). */
export function hashParaBuscaDigitos(termo: string): string {
  return hashParaBusca(apenasDigitos(termo));
}
