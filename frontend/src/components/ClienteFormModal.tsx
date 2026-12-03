import { useState, type ChangeEvent, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { Tabs } from './Tabs';
import { IconTrash, IconUpload, IconX } from './icons';
import { buscarEnderecoPorCep } from '../lib/cep';
import type { Carteira, Cliente, TipoDocumento } from '../types';

const TIPOS_DOCUMENTO: { valor: TipoDocumento; label: string }[] = [
  { valor: 'IDENTIFICACAO', label: 'Documento de identificação' },
  { valor: 'CPF', label: 'CPF' },
  { valor: 'COMPROVANTE_RESIDENCIA', label: 'Comprovante de residência' },
  { valor: 'COMPROVANTE_RENDA', label: 'Comprovante de renda' },
  { valor: 'CONTRATO', label: 'Contrato' },
  { valor: 'COMPLEMENTAR', label: 'Complementar' },
  { valor: 'OUTRO', label: 'Outro' },
];

const ACEITA_ARQUIVO = '.pdf,.jpg,.jpeg,.png,.webp,.doc,.docx';
const TAMANHO_MAX_MB = 10;

const CLIENTE_VAZIO = {
  veiculo: '',
  nomeCompleto: '',
  cpf: '',
  rg: '',
  dataNascimento: '',
  telefone: '',
  whatsapp: '',
  email: '',
  cep: '',
  endereco: '',
  numero: '',
  complemento: '',
  bairro: '',
  cidade: '',
  estado: '',
  profissao: '',
  renda: '',
  observacoes: '',
};

interface DocumentoStaged {
  id: string;
  tipo: TipoDocumento;
  arquivo: File;
}

/** Preenche o formulário com o cadastro atual (modo edição). */
function formDoCliente(cliente: Cliente): typeof CLIENTE_VAZIO {
  return {
    veiculo: cliente.veiculo ?? '',
    nomeCompleto: cliente.nomeCompleto ?? '',
    cpf: cliente.cpf ?? '',
    rg: cliente.rg ?? '',
    dataNascimento: cliente.dataNascimento ? String(cliente.dataNascimento).slice(0, 10) : '',
    telefone: cliente.telefone ?? '',
    whatsapp: cliente.whatsapp ?? '',
    email: cliente.email ?? '',
    cep: cliente.cep ?? '',
    endereco: cliente.endereco ?? '',
    numero: cliente.numero ?? '',
    complemento: cliente.complemento ?? '',
    bairro: cliente.bairro ?? '',
    cidade: cliente.cidade ?? '',
    estado: cliente.estado ?? '',
    profissao: cliente.profissao ?? '',
    renda: cliente.renda !== null && cliente.renda !== undefined ? String(cliente.renda) : '',
    observacoes: cliente.observacoes ?? '',
  };
}

/**
 * Formulário de cliente, usado tanto pro cadastro novo (tela Clientes)
 * quanto pra editar um cliente existente (página do cliente) — ex: o
 * cliente mudou de casa ou trocou de carro.
 *
 * Na edição: não tem a aba de documentos (anexos novos vão pela própria
 * página do cliente) e pede um motivo opcional, que fica no histórico de
 * alterações e aparece pra quem cobra.
 */
export function ClienteFormModal({
  cliente,
  carteiras,
  isAdmin,
  onFechar,
  onSalvo,
}: {
  cliente?: Cliente;
  carteiras: Carteira[];
  isAdmin: boolean;
  onFechar: () => void;
  onSalvo: (cliente: Cliente) => void;
}) {
  const editando = !!cliente;
  const [abaAtiva, setAbaAtiva] = useState('dados');
  const [form, setForm] = useState(() => (cliente ? formDoCliente(cliente) : CLIENTE_VAZIO));
  const [carteiraId, setCarteiraId] = useState(cliente?.carteiraId ?? '');
  const [motivo, setMotivo] = useState('');
  const [tipoDocSelecionado, setTipoDocSelecionado] = useState<TipoDocumento>('IDENTIFICACAO');
  const [documentos, setDocumentos] = useState<DocumentoStaged[]>([]);
  const [erroDoc, setErroDoc] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoDocs, setAvisoDocs] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [buscandoCep, setBuscandoCep] = useState(false);
  const [erroCep, setErroCep] = useState<string | null>(null);

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  /**
   * Busca o endereço assim que o CEP chegar a 8 dígitos e preenche
   * Endereço/Bairro/Cidade/Estado sozinho — quem cadastra só confere e, no
   * máximo, completa Número/Complemento. Continua editável na sequência
   * (não trava nenhum campo), então um CEP não encontrado ou uma API fora
   * do ar não impede de preencher tudo manualmente.
   */
  async function handleCepChange(valor: string) {
    set('cep', valor);
    setErroCep(null);

    const digitos = valor.replace(/\D/g, '');
    if (digitos.length !== 8) return;

    setBuscandoCep(true);
    const endereco = await buscarEnderecoPorCep(valor);
    setBuscandoCep(false);

    if (!endereco) {
      setErroCep('CEP não encontrado — preencha o endereço manualmente.');
      return;
    }

    setForm((f) => ({
      ...f,
      endereco: endereco.logradouro || f.endereco,
      bairro: endereco.bairro || f.bairro,
      cidade: endereco.localidade || f.cidade,
      estado: endereco.uf || f.estado,
    }));
  }

  function adicionarDocumento(e: ChangeEvent<HTMLInputElement>) {
    setErroDoc(null);
    const arquivo = e.target.files?.[0];
    e.target.value = '';
    if (!arquivo) return;

    if (arquivo.size > TAMANHO_MAX_MB * 1024 * 1024) {
      setErroDoc(`Arquivo maior que ${TAMANHO_MAX_MB} MB. Envie um arquivo menor.`);
      return;
    }

    setDocumentos((docs) => [...docs, { id: crypto.randomUUID(), tipo: tipoDocSelecionado, arquivo }]);
  }

  function removerDocumento(id: string) {
    setDocumentos((docs) => docs.filter((d) => d.id !== id));
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setAvisoDocs(null);
    setSalvando(true);

    try {
      let salvo: Cliente;

      if (editando && cliente) {
        // Manda o cadastro inteiro — o backend compara com o que já está
        // gravado e só registra (e sinaliza pra cobrança) o que mudou.
        // Campo apagado vai como "" e o backend grava como vazio.
        salvo = await api.put<Cliente>(`/clientes/${cliente.id}`, {
          ...form,
          renda: form.renda === '' ? null : Number(form.renda),
          carteiraId: isAdmin ? carteiraId || null : undefined,
          motivoAlteracao: motivo,
        });
        onSalvo(salvo);
        return;
      }

      const payload = {
        ...form,
        dataNascimento: form.dataNascimento || undefined,
        renda: form.renda ? Number(form.renda) : undefined,
        // Só tem efeito de verdade pra ADMIN — o backend ignora esse campo
        // pra OPERADOR e usa a carteira dele automaticamente.
        carteiraId: isAdmin ? carteiraId || null : undefined,
      };
      salvo = await api.post<Cliente>('/clientes', payload);
      const novoCliente = salvo;

      if (documentos.length > 0) {
        const falhas: string[] = [];
        for (const doc of documentos) {
          try {
            const formData = new FormData();
            formData.append('arquivo', doc.arquivo);
            formData.append('tipo', doc.tipo);
            await api.upload(`/clientes/${novoCliente.id}/documentos`, formData);
          } catch {
            falhas.push(doc.arquivo.name);
          }
        }
        if (falhas.length > 0) {
          setAvisoDocs(
            `Cliente salvo, mas ${falhas.length} documento(s) não foram enviados (${falhas.join(', ')}). Anexe novamente pela página do cliente.`,
          );
        }
      }

      onSalvo(novoCliente);
    } catch (err) {
      setErro(
        err instanceof ApiError
          ? err.message
          : 'Não foi possível salvar o cliente. Confira os dados (CPF já pode estar cadastrado).',
      );
    } finally {
      setSalvando(false);
    }
  }

  const campo =
    'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-xl bg-white dark:bg-gray-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">
            {editando ? `Editar cliente${cliente?.codigo ? ` #${cliente.codigo}` : ''}` : 'Novo cliente'}
          </h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600 dark:hover:text-gray-400">
            <IconX className="h-5 w-5" />
          </button>
        </div>

        <Tabs
          ativa={abaAtiva}
          onChange={setAbaAtiva}
          tabs={[
            { id: 'dados', label: 'Dados' },
            { id: 'endereco', label: 'Endereço e veículo' },
            ...(editando
              ? []
              : [{ id: 'documentos', label: `Documentos${documentos.length > 0 ? ` (${documentos.length})` : ''}` }]),
            { id: 'adicional', label: 'Informações adicionais' },
          ]}
        />

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {abaAtiva === 'dados' && (
              <div className="grid gap-4 md:grid-cols-2">
                {isAdmin && (
                  <div className="md:col-span-2">
                    <label className={rotulo}>Carteira</label>
                    <select value={carteiraId} onChange={(e) => setCarteiraId(e.target.value)} className={campo}>
                      <option value="">Sem carteira (definir depois)</option>
                      {carteiras.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
                <div className="md:col-span-2">
                  <label className={rotulo}>Nome completo</label>
                  <input required value={form.nomeCompleto} onChange={(e) => set('nomeCompleto', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>CPF</label>
                  <input required value={form.cpf} onChange={(e) => set('cpf', e.target.value)} className={campo} placeholder="000.000.000-00" />
                </div>
                <div>
                  <label className={rotulo}>RG</label>
                  <input value={form.rg} onChange={(e) => set('rg', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Data de nascimento</label>
                  <input type="date" value={form.dataNascimento} onChange={(e) => set('dataNascimento', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Telefone</label>
                  <input value={form.telefone} onChange={(e) => set('telefone', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>WhatsApp</label>
                  <input value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>E-mail</label>
                  <input type="email" value={form.email} onChange={(e) => set('email', e.target.value)} className={campo} />
                </div>
              </div>
            )}

            {abaAtiva === 'endereco' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className={rotulo}>CEP</label>
                  <input
                    value={form.cep}
                    onChange={(e) => handleCepChange(e.target.value)}
                    placeholder="00000-000"
                    maxLength={9}
                    className={campo}
                  />
                  {buscandoCep && <p className="mt-1 text-xs text-gray-400 dark:text-gray-500">Buscando endereço...</p>}
                  {erroCep && <p className="mt-1 text-xs text-amber-600 dark:text-amber-400">{erroCep}</p>}
                </div>
                <div />
                <div className="md:col-span-2">
                  <label className={rotulo}>Endereço</label>
                  <input value={form.endereco} onChange={(e) => set('endereco', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Número</label>
                  <input value={form.numero} onChange={(e) => set('numero', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Complemento</label>
                  <input value={form.complemento} onChange={(e) => set('complemento', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Bairro</label>
                  <input value={form.bairro} onChange={(e) => set('bairro', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Cidade</label>
                  <input value={form.cidade} onChange={(e) => set('cidade', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Estado (UF)</label>
                  <input
                    maxLength={2}
                    value={form.estado}
                    onChange={(e) => set('estado', e.target.value.toUpperCase())}
                    className={campo}
                  />
                </div>
                <div className="md:col-span-2">
                  <label className={rotulo}>Veículo</label>
                  <input
                    value={form.veiculo}
                    onChange={(e) => set('veiculo', e.target.value)}
                    placeholder="Modelo, cor e placa — ex: Gol prata, ABC1D23"
                    className={campo}
                  />
                </div>
              </div>
            )}

            {abaAtiva === 'documentos' && !editando && (
              <div className="space-y-4">
                <p className="text-sm text-gray-500 dark:text-gray-400">
                  Anexe os documentos do cliente agora, ou envie depois pela página do cliente.
                </p>
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-gray-300 dark:border-gray-700 p-3">
                  <select
                    value={tipoDocSelecionado}
                    onChange={(e) => setTipoDocSelecionado(e.target.value as TipoDocumento)}
                    className="rounded-lg border border-gray-300 dark:border-gray-700 px-2 py-1.5 text-sm"
                  >
                    {TIPOS_DOCUMENTO.map((t) => (
                      <option key={t.valor} value={t.valor}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <label className="flex cursor-pointer items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700">
                    <IconUpload className="h-4 w-4" />
                    Escolher arquivo
                    <input type="file" accept={ACEITA_ARQUIVO} onChange={adicionarDocumento} className="hidden" />
                  </label>
                </div>

                {erroDoc && <p className="text-sm text-red-600 dark:text-red-400">{erroDoc}</p>}

                {documentos.length > 0 && (
                  <ul className="space-y-2">
                    {documentos.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between rounded-lg border border-gray-100 dark:border-gray-800 px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gray-800 dark:text-gray-200">{doc.arquivo.name}</p>
                          <p className="text-xs text-gray-500 dark:text-gray-400">
                            {TIPOS_DOCUMENTO.find((t) => t.valor === doc.tipo)?.label}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removerDocumento(doc.id)}
                          className="flex-shrink-0 rounded-md p-1.5 text-gray-400 dark:text-gray-500 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <IconTrash className="h-4 w-4" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {abaAtiva === 'adicional' && (
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className={rotulo}>Profissão</label>
                  <input value={form.profissao} onChange={(e) => set('profissao', e.target.value)} className={campo} />
                </div>
                <div>
                  <label className={rotulo}>Renda (R$)</label>
                  <input type="number" step="0.01" min="0" value={form.renda} onChange={(e) => set('renda', e.target.value)} className={campo} />
                </div>
                <div className="md:col-span-2">
                  <label className={rotulo}>Observações</label>
                  <textarea rows={4} value={form.observacoes} onChange={(e) => set('observacoes', e.target.value)} className={campo} />
                </div>
              </div>
            )}
          </div>

          <div className="border-t border-gray-100 dark:border-gray-800 px-6 py-4">
            {editando && (
              <div className="mb-3">
                <label className={rotulo}>
                  Motivo da alteração{' '}
                  <span className="font-normal text-gray-400 dark:text-gray-500">(opcional — aparece no histórico pra quem cobra)</span>
                </label>
                <input
                  value={motivo}
                  onChange={(e) => setMotivo(e.target.value)}
                  maxLength={500}
                  placeholder="Ex: mudou de casa, trocou de carro, número novo"
                  className={campo}
                />
              </div>
            )}
            {erro && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{erro}</p>}
            {avisoDocs && <p className="mb-2 text-sm text-amber-600 dark:text-amber-400">{avisoDocs}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onFechar}
                className="rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {salvando ? 'Salvando...' : editando ? 'Salvar alterações' : 'Salvar cliente'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
