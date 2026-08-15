import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { Tabs } from '../components/Tabs';
import { ClassificacaoBadge } from '../components/StatusBadge';
import { IconPlus, IconTrash, IconUpload, IconX } from '../components/icons';
import { classificacaoClienteLabel } from '../lib/format';
import { buscarEnderecoPorCep } from '../lib/cep';
import { useAuth } from '../context/AuthContext';
import type { Carteira, Cliente, ClassificacaoCliente, TipoDocumento } from '../types';

const OPCOES_CLASSIFICACAO: { valor: ClassificacaoCliente | ''; label: string }[] = [
  { valor: '', label: 'Todas as classificações' },
  { valor: 'BOM', label: classificacaoClienteLabel.BOM },
  { valor: 'RUIM', label: classificacaoClienteLabel.RUIM },
  { valor: 'NEUTRO', label: classificacaoClienteLabel.NEUTRO },
];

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

function ModalNovoCliente({
  carteiras,
  isAdmin,
  onFechar,
  onSalvo,
}: {
  carteiras: Carteira[];
  isAdmin: boolean;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [abaAtiva, setAbaAtiva] = useState('dados');
  const [form, setForm] = useState(CLIENTE_VAZIO);
  const [carteiraId, setCarteiraId] = useState('');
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
      const payload = {
        ...form,
        dataNascimento: form.dataNascimento || undefined,
        renda: form.renda ? Number(form.renda) : undefined,
        // Só tem efeito de verdade pra ADMIN — o backend ignora esse campo
        // pra OPERADOR e usa a carteira dele automaticamente.
        carteiraId: isAdmin ? carteiraId || null : undefined,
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
    'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-2xl flex-col rounded-xl bg-white dark:bg-gray-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">Novo cliente</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600 dark:hover:text-gray-400">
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
              </div>
            )}

            {abaAtiva === 'documentos' && (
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
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';
  const podeEditar = usuario?.role !== 'LIBERACAO';
  // Ver a carteira de cada cliente (coluna + filtro) faz sentido pra quem
  // enxerga mais de uma: ADMIN e LIBERACAO (que precisa saber onde cada
  // cliente está cadastrado pra conferir antes de liberar). OPERADOR já
  // enxerga só a própria carteira em toda listagem (escopo no backend), então
  // a coluna seria sempre igual pra ele — sem utilidade.
  const podeVerCarteiras = usuario?.role !== 'OPERADOR';
  const [searchParams, setSearchParams] = useSearchParams();
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [busca, setBusca] = useState(searchParams.get('busca') ?? '');
  const [classificacao, setClassificacao] = useState<ClassificacaoCliente | ''>(
    (searchParams.get('classificacao') as ClassificacaoCliente | null) ?? '',
  );
  const [carteiraFiltro, setCarteiraFiltro] = useState(searchParams.get('carteiraId') ?? '');
  const [carregando, setCarregando] = useState(true);
  const [mostrarModal, setMostrarModal] = useState(false);
  const [erroLista, setErroLista] = useState<string | null>(null);

  async function carregar(filtros: { busca?: string; classificacao?: ClassificacaoCliente | ''; carteiraId?: string } = {}) {
    const termoBusca = filtros.busca ?? busca;
    const classificacaoFiltro = filtros.classificacao ?? classificacao;
    const carteiraIdFiltro = filtros.carteiraId ?? carteiraFiltro;

    setCarregando(true);
    setErroLista(null);
    try {
      const params = new URLSearchParams();
      if (termoBusca) params.set('busca', termoBusca);
      if (classificacaoFiltro) params.set('classificacao', classificacaoFiltro);
      if (carteiraIdFiltro) params.set('carteiraId', carteiraIdFiltro);
      const resposta = await api.get<{ dados: Cliente[] }>(`/clientes?${params.toString()}`);
      setClientes(resposta.dados);
    } catch (err) {
      setErroLista(err instanceof ApiError ? err.message : 'Não foi possível carregar os clientes.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar({
      busca: searchParams.get('busca') ?? '',
      classificacao: (searchParams.get('classificacao') as ClassificacaoCliente | null) ?? '',
      carteiraId: searchParams.get('carteiraId') ?? '',
    });
    if (podeVerCarteiras) {
      api.get<Carteira[]>('/carteiras').then(setCarteiras).catch(() => {
        // silencioso: sem a lista, o filtro/seletor de carteira só fica vazio
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleBuscar() {
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (classificacao) params.classificacao = classificacao;
    if (carteiraFiltro) params.carteiraId = carteiraFiltro;
    setSearchParams(params);
    carregar();
  }

  function handleClassificacaoChange(valor: ClassificacaoCliente | '') {
    setClassificacao(valor);
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (valor) params.classificacao = valor;
    if (carteiraFiltro) params.carteiraId = carteiraFiltro;
    setSearchParams(params);
    carregar({ classificacao: valor });
  }

  function handleCarteiraFiltroChange(valor: string) {
    setCarteiraFiltro(valor);
    const params: Record<string, string> = {};
    if (busca) params.busca = busca;
    if (classificacao) params.classificacao = classificacao;
    if (valor) params.carteiraId = valor;
    setSearchParams(params);
    carregar({ carteiraId: valor });
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clientes"
        subtitle="Cadastro e consulta de clientes"
        actions={
          podeEditar && (
            <button
              onClick={() => setMostrarModal(true)}
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <IconPlus className="h-4 w-4" />
              Novo cliente
            </button>
          )
        }
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
        <input
          placeholder="Buscar por nome, CPF ou telefone..."
          value={busca}
          onChange={(e) => setBusca(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && handleBuscar()}
          className="w-full max-w-md rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
        />
        <select
          value={classificacao}
          onChange={(e) => handleClassificacaoChange(e.target.value as ClassificacaoCliente | '')}
          className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
        >
          {OPCOES_CLASSIFICACAO.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.label}
            </option>
          ))}
        </select>
        {podeVerCarteiras && (
          <select
            value={carteiraFiltro}
            onChange={(e) => handleCarteiraFiltroChange(e.target.value)}
            className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
          >
            <option value="">Todas as carteiras</option>
            {carteiras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={handleBuscar}
          className="rounded-lg bg-gray-100 dark:bg-gray-800 px-3 py-2 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-200 dark:hover:bg-gray-700"
        >
          Buscar
        </button>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Código</th>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">CPF</th>
              <th className="px-4 py-3">Telefone</th>
              <th className="px-4 py-3">Cidade/UF</th>
              {podeVerCarteiras && <th className="px-4 py-3">Carteira</th>}
              <th className="px-4 py-3">Classificação</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={podeVerCarteiras ? 7 : 6} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Carregando...
                </td>
              </tr>
            ) : erroLista ? (
              <tr>
                <td colSpan={podeVerCarteiras ? 7 : 6} className="px-4 py-6 text-center text-red-600 dark:text-red-400">
                  {erroLista}
                </td>
              </tr>
            ) : clientes.length === 0 ? (
              <tr>
                <td colSpan={podeVerCarteiras ? 7 : 6} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">
                  Nenhum cliente encontrado.
                </td>
              </tr>
            ) : (
              clientes.map((cliente) => (
                <tr key={cliente.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3 text-gray-500 dark:text-gray-400">#{cliente.codigo}</td>
                  <td className="px-4 py-3">
                    <Link to={`/clientes/${cliente.id}`} className="font-medium text-brand-600 dark:text-brand-200 hover:underline">
                      {cliente.nomeCompleto}
                    </Link>
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.cpf}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{cliente.telefone || '-'}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                    {[cliente.cidade, cliente.estado].filter(Boolean).join('/') || '-'}
                  </td>
                  {podeVerCarteiras && (
                    <td className="px-4 py-3 text-gray-600 dark:text-gray-400">
                      {cliente.carteira?.nome ?? <span className="text-amber-600 dark:text-amber-400">Sem carteira</span>}
                    </td>
                  )}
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
          carteiras={carteiras}
          isAdmin={isAdmin}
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
