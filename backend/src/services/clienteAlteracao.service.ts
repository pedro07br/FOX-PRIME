/**
 * Detecta o que realmente mudou numa edição de cadastro de cliente.
 *
 * A tela de edição manda o formulário inteiro (não só o que a pessoa
 * mexeu), então comparar campo a campo com o que já está gravado é o que
 * permite: (1) gravar só o que mudou, (2) registrar no histórico quais
 * campos mudaram de verdade, com o valor anterior e o novo, e (3) só
 * sinalizar 'cadastro alterado' pra quem cobra quando algo mudou mesmo.
 *
 * Função pura (sem banco, sem criptografia) — recebe o cliente já
 * decifrado e os dados validados pelo zod.
 */

export interface AlteracaoCampo {
  campo: string;
  antes: string | null;
  depois: string | null;
}

/** Campos de cadastro que podem ser editados e entram no histórico. */
export const CAMPOS_EDITAVEIS_CLIENTE = [
  'nomeCompleto',
  'cpf',
  'rg',
  'dataNascimento',
  'telefone',
  'whatsapp',
  'email',
  'cep',
  'endereco',
  'numero',
  'complemento',
  'bairro',
  'cidade',
  'estado',
  'veiculo',
  'profissao',
  'renda',
  'observacoes',
  'carteiraId',
] as const;

/**
 * Converte qualquer valor de campo pra uma forma comparável/legível:
 * vazio/nulo vira null, data vira AAAA-MM-DD, número vira texto. Assim
 * '' e null contam como iguais.
 */
export function normalizarValorCampo(valor: unknown): string | null {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  }
  if (typeof valor === 'number') return Number.isFinite(valor) ? String(valor) : null;
  const texto = String(valor).trim();
  return texto === '' ? null : texto;
}

/**
 * Renda vem do formulário como número (1500) e do banco como texto
 * ('1500' ou '1500.00') — compara pelo valor numérico. Os outros campos
 * comparam como texto (não dá pra fazer isso com CEP/telefone, senão
 * '01310-100' perderia o zero da frente).
 */
// Documentos/contatos: o backend passou a gravar num formato padrão
// ("111.444.777-35", "(21) 98393-2593"), mas cadastros antigos podem estar
// em outro ("11144477735", "21 98393-2593"). Mudar só a pontuação não é
// alteração de verdade — não deve aparecer no histórico nem acender o
// aviso de "cadastro alterado" pra quem cobra.
const CAMPOS_COMPARADOS_SEM_PONTUACAO = new Set(['cpf', 'rg', 'telefone', 'whatsapp', 'cep']);

function semPontuacao(valor: string): string {
  return valor.replace(/[^0-9A-Za-z]/g, '').toUpperCase();
}

function iguais(campo: string, antes: string | null, depois: string | null): boolean {
  if (campo === 'renda' && antes !== null && depois !== null) {
    return Number(antes) === Number(depois);
  }
  if (CAMPOS_COMPARADOS_SEM_PONTUACAO.has(campo) && antes !== null && depois !== null) {
    return semPontuacao(antes) === semPontuacao(depois);
  }
  return antes === depois;
}

export function detectarAlteracoes(
  atual: Record<string, unknown>,
  novos: Record<string, unknown>,
): AlteracaoCampo[] {
  const alteracoes: AlteracaoCampo[] = [];

  for (const campo of CAMPOS_EDITAVEIS_CLIENTE) {
    if (!(campo in novos) || novos[campo] === undefined) continue;

    const antes = normalizarValorCampo(atual[campo]);
    const depois = normalizarValorCampo(novos[campo]);

    if (!iguais(campo, antes, depois)) alteracoes.push({ campo, antes, depois });
  }

  return alteracoes;
}
