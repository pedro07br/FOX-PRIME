/**
 * Cargos do sistema e o que cada um pode fazer — fonte única pra rotas
 * (permission.middleware.ts) e escopo de carteira (escopoCarteira.ts).
 *
 * - ADMIN: tudo, inclusive Dashboard e Relatórios (exclusivos dele).
 * - OPERADOR: só a própria carteira; cadastra/edita clientes, abre
 *   empréstimos, registra pagamentos e anexa comprovante de liberação.
 * - LIBERACAO: enxerga todas as carteiras; anexa comprovante de liberação e
 *   cadastra clientes novos (escolhendo a carteira). Não edita cadastro nem
 *   abre empréstimo.
 * - VENDEDOR: só a própria carteira (obrigatória); só cadastra clientes (que
 *   caem na carteira dele) e abre empréstimos novos.
 */
export type Role = 'ADMIN' | 'OPERADOR' | 'LIBERACAO' | 'VENDEDOR';

export const ROLES: readonly Role[] = ['ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR'] as const;

/** Cargos que só enxergam (e só cadastram em) a própria carteira. */
export function restritoACarteira(role: Role | undefined | null): boolean {
  return role === 'OPERADOR' || role === 'VENDEDOR';
}

/** Cargos que precisam ter uma carteira atribuída pra funcionar. */
export function exigeCarteira(role: Role | undefined | null): boolean {
  return restritoACarteira(role);
}
