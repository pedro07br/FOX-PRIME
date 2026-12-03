import { formatDataHora } from '../lib/format';
import type { UsuarioResumo } from '../types';

/**
 * "Cadastrado por <nome completo> em <data>" — pra saber quem lançou cada
 * cliente/empréstimo (e quem liberou). Registros antigos, de antes desse
 * controle, podem não ter o usuário: aparece "—".
 */
export function CadastradoPor({
  usuario,
  data,
  rotulo = 'Cadastrado por',
  className = '',
}: {
  usuario?: UsuarioResumo | null;
  data?: string | null;
  rotulo?: string;
  className?: string;
}) {
  return (
    <p className={`text-xs text-gray-500 dark:text-gray-400 ${className}`}>
      {rotulo}{' '}
      <span className="font-medium text-gray-700 dark:text-gray-300">{usuario?.nome ?? '—'}</span>
      {data && ` em ${formatDataHora(data)}`}
    </p>
  );
}
