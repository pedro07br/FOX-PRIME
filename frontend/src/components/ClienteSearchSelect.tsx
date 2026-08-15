import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import type { Cliente } from '../types';

/**
 * Campo de escolha de cliente por busca (nome/CPF/telefone) em vez de uma
 * lista suspensa com todo mundo cadastrado — junto com a lista de clientes
 * crescendo, rolar um <select> gigante fica inviável rápido.
 *
 * `clienteInicial` serve pra já chegar com um cliente selecionado (ex: veio
 * da página do cliente com `?clienteId=` na URL) sem precisar buscar de novo.
 */
export function ClienteSearchSelect({
  value,
  onChange,
  clienteInicial,
  placeholder = 'Buscar cliente por nome, CPF ou telefone...',
  travado = false,
}: {
  value: string;
  onChange: (clienteId: string, cliente: Cliente | null) => void;
  clienteInicial?: Cliente | null;
  placeholder?: string;
  /** Esconde o botão "Trocar" — usado quando o cliente já vem definido pelo contexto (ex: renovação de um empréstimo específico) e não deve ser alterado nesta tela. */
  travado?: boolean;
}) {
  const [selecionado, setSelecionado] = useState<Cliente | null>(clienteInicial ?? null);
  const [busca, setBusca] = useState('');
  const [resultados, setResultados] = useState<Cliente[]>([]);
  const [buscando, setBuscando] = useState(false);

  // Se o pai carregar o cliente inicial de forma assíncrona (ex: buscando
  // pelo id da URL), reflete assim que chegar.
  useEffect(() => {
    if (clienteInicial) setSelecionado(clienteInicial);
  }, [clienteInicial]);

  // Se o valor for limpo por fora (ex: reset de formulário), limpa a seleção também.
  useEffect(() => {
    if (!value) setSelecionado(null);
  }, [value]);

  useEffect(() => {
    if (!busca.trim() || selecionado) {
      setResultados([]);
      return;
    }
    let ativo = true;
    setBuscando(true);
    const timeout = setTimeout(() => {
      api
        .get<{ dados: Cliente[] }>(`/clientes?busca=${encodeURIComponent(busca.trim())}&tamanhoPagina=6`)
        .then((r) => {
          if (ativo) setResultados(r.dados);
        })
        .catch(() => {
          if (ativo) setResultados([]);
        })
        .finally(() => {
          if (ativo) setBuscando(false);
        });
    }, 350);
    return () => {
      ativo = false;
      clearTimeout(timeout);
    };
  }, [busca, selecionado]);

  function selecionar(cliente: Cliente) {
    setSelecionado(cliente);
    setResultados([]);
    setBusca('');
    onChange(cliente.id, cliente);
  }

  function trocar() {
    setSelecionado(null);
    onChange('', null);
  }

  if (selecionado) {
    return (
      <div className="flex items-center justify-between rounded-lg border border-gray-300 dark:border-gray-700 bg-gray-50 dark:bg-gray-800 px-3 py-2 text-sm">
        <div>
          <span className="font-medium text-gray-800 dark:text-gray-200">{selecionado.nomeCompleto}</span>
          <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{selecionado.cpf}</span>
        </div>
        {!travado && (
          <button type="button" onClick={trocar} className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline">
            Trocar
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="relative">
      <input
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none"
      />
      {busca.trim() && (
        <div className="absolute z-10 mt-1 w-full overflow-hidden rounded-lg border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-lg">
          {buscando ? (
            <p className="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">Buscando...</p>
          ) : resultados.length === 0 ? (
            <p className="px-3 py-2 text-sm text-gray-400 dark:text-gray-500">Nenhum cliente encontrado.</p>
          ) : (
            resultados.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => selecionar(c)}
                className="block w-full px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                <span className="font-medium text-gray-800 dark:text-gray-200">{c.nomeCompleto}</span>
                <span className="ml-2 text-xs text-gray-500 dark:text-gray-400">{c.cpf}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
