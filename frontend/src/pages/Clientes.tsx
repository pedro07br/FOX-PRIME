import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { Tabs } from '../components/Tabs';
import { ClassificacaoBadge } from '../components/StatusBadge';
import { IconPlus, IconTrash, IconUpload, IconX } from '../components/icons';
import { classificacaoClienteLabel } from '../lib/format';
import type { Cliente, TipoDocumento } from '../types';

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

function ModalNovoCliente({ onFechar, onSalvo }: { onFechar: () => void; onSalvo: () => void }) {
  const [abaAtiva, setAbaAtiva] = useState('dados');
  const [form, setForm] = useState(CLIENTE_VAZIO);
  const [tipoDocSelecionado, setTipoDocSelecionado] = useState<TipoDocumento>('IDENTIFICACAO');
  const [documentos, setDocumentos] = useState<DocumentoStaged[]>([]);
  const [erroDoc, setErroDoc] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [avisoDocs, setAvisoDocs] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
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
      const payload = {
        ...form,
        dataNascimento: form.dataNascimento || undefined,
        renda: form.renda ? Number(form.renda) : undefined,
      };
      const cliente = await api.post<Cliente>('/clientes', payload);

      if (documentos.length > 0) {
        const falhas: string[] = [];
        for (const doc of documentos) {
          try {
            const formData = new FormData();
            formData.append('arquivo', doc.arquivo);
            formData.append('tipo', doc.tipo);
            await api.upload(`/clientes/${cliente.id}/documentos`, formData);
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

      onSalvo();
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
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-xl bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">Novo cliente</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
            <IconX className="h-5 w-5" />
          </button>
        </div>

        <Tabs
          ativa={abaAtiva}
          onChange={setAbaAtiva}
          tabs={[
            { id: 'dados', label: 'Dados' },
            { id: 'endereco', label: 'Endereço' },
            { id: 'documentos', label: `Documentos${documentos.length > 0 ? ` (${documentos.length})` : ''}` },
            { id: 'adicional', label: 'Informações adicionais' },
          ]}
        />

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 overflow-y-auto px-6 py-5">
            {abaAtiva === 'dados' && (
              <div className="grid gap-4 md:grid-cols-2">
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
                  <input value={form.cep} onChange={(e) => set('cep', e.target.value)} className={campo} />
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
              </div>
            )}

            {abaAtiva === 'documentos' && (
              <div className="space-y-4">
                <p className="text-sm text-gray-500">
                  Anexe os documentos do cliente agora, ou envie depois pela página do cliente.
                </p>
                <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-gray-300 p-3">
                  <select
                    value={tipoDocSelecionado}
                    onChange={(e) => setTipoDocSelecionado(e.target.value as TipoDocumento)}
                    className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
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

                {erroDoc && <p className="text-sm text-red-600">{erroDoc}</p>}

                {documentos.length > 0 && (
                  <ul className="space-y-2">
                    {documentos.map((doc) => (
                      <li
                        key={doc.id}
                        className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-sm"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-medium text-gray-800">{doc.arquivo.name}</p>
                          <p className="text-xs text-gray-500">
                            {TIPOS_DOCUMENTO.find((t) => t.valor === doc.tipo)?.label}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => removerDocumento(doc.id)}
                          className="flex-shrink-0 rounded-md p-1.5 text-gray-400 hover:bg-red-50 hover:text-red-600"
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

          <div className="border-t border-gray-100 px-6 py-4">
            {erro && <p className="mb-2 text-sm text-red-600">{erro}</p>}
            {avisoDocs && <p className="mb-2 text-sm text-amber-600">{avisoDocs}</p>}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={onFechar}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {salvando ? 'Salvando...' : 'Salvar cliente'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Clientes() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [busca, setBusca] = useState(searchParams.get('busca') ?? '');
  const [carregando, setCarregando] = useState(true);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [erroLista, setErroLista] = useState<string | null>(null);

  async function carregar(termoBusca = busca) {
    setCarregando(true);
    setErroLista(null);
    try {
      const resposta = await api.get<{ dados: Cliente[] }>(
        `/clientes?busca=${encodeURIComponent(termoBusca)}`,
      );
      setClientes(resposta.dados);
    } catch (err) {
      setErroLista(err instanceof ApiError ? err.message : 'Não foi possível carregar os clientes.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar(searchParams.get('busca') ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleBuscar() {
    setSearchParams(busca ? { busca } : {});
    carregar();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        subtitle="Cadastro e consulta de clientes"
        actions={
          <button
            onClick={() => setMostrarModal(true)}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
          >
            <IconPlus className="h-4 w-4" />
            Novo cliente
          </button>
        }
      />

      <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
        <input
          placeholder="Buscar por nome, CPF ou telefone..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleBuscar()}
          className="w-full max-w-md rounded-lg border border-gray-300 px-3 py-2 text-sm"
        />
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">CPF</th>
              <th className="px-4 py-3">Telefone</th>
              <th className="px-4 py-3">Cidade/UF</th>
              <th className="px-4 py-3">Classificação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {carregando ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            ) : erroLista ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-red-600">
                  {erroLista}
                </td>
              </tr>
            ) : clientes.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-gray-400">
                  Nenhum cliente encontrado.
                </td>
              </tr>
            ) : (
              clientes.map((cliente) => (
                <tr key={cliente.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-500">#{cliente.codigo}</td>
                  <td className="px-4 py-3">
                    <Link to={`/clientes/${cliente.id}`} className="font-medium text-brand-600 hover:underline">
                      {cliente.nomeCompleto}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-600">{cliente.cpf}</td>
                  <td className="px-4 py-3 text-gray-600">{cliente.telefone || '-'}</td>
                  <td className="px-4 py-3 text-gray-600">
                    {[cliente.cidade, cliente.estado].filter(Boolean).join('/') || '-'}
                  </td>
                  <td className="px-4 py-3">
                    {cliente.classificacao && (
                      <ClassificacaoBadge
                        classificacao={cliente.classificacao}
                        label={classificacaoClienteLabel[cliente.classificacao]}
                      />
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {mostrarModal && (
        <ModalNovoCliente
          onFechar={() => setMostrarModal(false)}
          onSalvo={() => {
            setMostrarModal(false);
            carregar();
          }}
        />
      )}
    </div>
  );
}
