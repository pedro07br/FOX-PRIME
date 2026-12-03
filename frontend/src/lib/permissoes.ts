import type { Role } from '../types';

/**
 * O que cada cargo pode fazer na tela — espelha as regras do backend
 * (backend/src/utils/papeis.ts e as rotas). Esconder aqui é só pra não
 * mostrar botão/menu que daria "sem permissão"; quem bloqueia de verdade é
 * a API.
 *
 * - ADMIN: tudo. Dashboard e Relatórios são só dele.
 * - OPERADOR: só a própria carteira; cadastra/edita cliente, abre
 *   empréstimo, registra pagamento e anexa comprovante de liberação.
 * - LIBERACAO: vê todas as carteiras; anexa comprovante de liberação e
 *   cadastra clientes novos.
 * - VENDEDOR: só a própria carteira; só cadastra clientes e abre empréstimos.
 */
type RoleOuNada = Role | null | undefined;

function um(role: RoleOuNada, ...papeis: Role[]): boolean {
  return !!role && papeis.includes(role);
}

export const pode = {
  verDashboard: (r: RoleOuNada) => um(r, 'ADMIN'),
  verRelatorios: (r: RoleOuNada) => um(r, 'ADMIN'),
  cadastrarCliente: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR'),
  editarCliente: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR'),
  anexarDocumentoCliente: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR'),
  /** Escolher a carteira ao CADASTRAR um cliente (os outros usam a própria). */
  escolherCarteiraNoCadastro: (r: RoleOuNada) => um(r, 'ADMIN', 'LIBERACAO'),
  criarEmprestimo: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR', 'VENDEDOR'),
  registrarPagamento: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR'),
  anexarComprovanteLiberacao: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR', 'LIBERACAO'),
  /** Telas de cobrança: liberação, inadimplência, notificações, pacotes, bons/ruins. */
  verCobranca: (r: RoleOuNada) => um(r, 'ADMIN', 'OPERADOR', 'LIBERACAO'),
};

/** Cargos que enxergam só a própria carteira. */
export function restritoACarteira(r: RoleOuNada): boolean {
  return um(r, 'OPERADOR', 'VENDEDOR');
}

/** Primeira tela depois do login (o Dashboard é só do ADMIN). */
export function paginaInicial(r: RoleOuNada): string {
  if (r === 'ADMIN') return '/';
  if (r === 'LIBERACAO') return '/liberacao';
  return '/clientes';
}
