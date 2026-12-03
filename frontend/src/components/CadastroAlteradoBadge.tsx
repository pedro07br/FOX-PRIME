import { cadastroAlteradoRecentemente, DIAS_AVISO_CADASTRO_ALTERADO, formatData } from '../lib/format';

/**
 * Selo "Cadastro alterado" — aparece ao lado do nome do cliente (lista de
 * clientes, inadimplência, detalhe do empréstimo) quando o cadastro foi
 * editado nos últimos DIAS_AVISO_CADASTRO_ALTERADO dias. É o sinal pra
 * quem vai cobrar conferir o endereço/telefone/veículo novos antes de
 * sair pra cobrança. O detalhe (o que mudou, antes/depois, motivo) fica no
 * histórico da página do cliente.
 */
export function CadastroAlteradoBadge({ data }: { data?: string | null }) {
  if (!cadastroAlteradoRecentemente(data)) return null;
  return (
    <span
      title={`Cadastro alterado em ${formatData(data)} — confira endereço, telefone e veículo na página do cliente. (Aviso some após ${DIAS_AVISO_CADASTRO_ALTERADO} dias.)`}
      className="ml-2 inline-flex items-center rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
    >
      Cadastro alterado
    </span>
  );
}
