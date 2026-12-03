import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import {
  cadastroAlteradoRecentemente,
  campoClienteLabel,
  classificacaoClienteLabel,
  formatData,
  formatDataHora,
  formatMoeda,
  statusEmprestimoLabel,
  tipoDocumentoLabel,
} from '../lib/format';
import { StatusBadge, ClassificacaoBadge } from '../components/StatusBadge';
import { IconDownload, IconFileText, IconPencil, IconTrash, IconUpload } from '../components/icons';
import { ClienteFormModal } from '../components/ClienteFormModal';
import { CadastradoPor } from '../components/CadastradoPor';
import { pode } from '../lib/permissoes';
import { useAuth } from '../context/AuthContext';
import type { Carteira, Cliente, ClienteAlteracao, ClassificacaoCliente, TipoDocumento } from '../types';

/** Valor legível de um campo no histórico (datas e renda formatadas). */
function valorHistorico(campo: string, valor: string | null): string {
  if (valor === null || valor === '') return '(vazio)';
  if (campo === 'dataNascimento') return formatData(`${valor}T12:00:00`);
  if (campo === 'renda') return formatMoeda(valor);
  return valor;
}

const TIPOS_DOCUMENTO: TipoDocumento[] = [
  'IDENTIFICACAO',
  'CPF',
  'COMPROVANTE_RESIDENCIA',
  'COMPROVANTE_RENDA',
  'CONTRATO',
  'COMPLEMENTAR',
  'OUTRO',
];

export default function ClienteDetalhe() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { usuario } = useAuth();
  const podeEditar = pode.editarCliente(usuario?.role);
  const podeAnexarDocumento = pode.anexarDocumentoCliente(usuario?.role);
  const podeCriarEmprestimo = pode.criarEmprestimo(usuario?.role);
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [tipoDoc, setTipoDoc] = useState<TipoDocumento>('IDENTIFICACAO');
  const [enviandoDoc, setEnviandoDoc] = useState(false);
  const [erroDoc, setErroDoc] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvandoClassificacao, setSalvandoClassificacao] = useState(false);
  const [excluindo, setExcluindo] = useState(false);
  const [editando, setEditando] = useState(false);
  const [carteiras, setCarteiras] = useState<Carteira[]>([]);
  const [alteracoes, setAlteracoes] = useState<ClienteAlteracao[]>([]);
  const inputRef = useRef<HTMLInputElement>(null);

  async function carregar() {
    if (!id) return;
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Cliente>(`/clientes/${id}`);
      setCliente(dados);
      carregarAlteracoes();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar o cliente.');
    } finally {
      setCarregando(false);
    }
  }

  // Histórico de edições do cadastro. Falha aqui não impede de ver o
  // cliente — a seção só fica vazia.
  async function carregarAlteracoes() {
    if (!id) return;
    try {
      setAlteracoes(await api.get<ClienteAlteracao[]>(`/clientes/${id}/alteracoes`));
    } catch {
      setAlteracoes([]);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Só ADMIN escolhe/troca a carteira no formulário de edição.
  useEffect(() => {
    if (usuario?.role !== 'ADMIN') return;
    api.get<Carteira[]>('/carteiras').then(setCarteiras).catch(() => {
      // silencioso: sem a lista, o seletor de carteira só fica vazio
    });
  }, [usuario?.role]);

  async function handleUpload() {
    const arquivo = inputRef.current?.files?.[0];
    if (!arquivo || !id) return;

    setErroDoc(null);

    if (arquivo.size > 10 * 1024 * 1024) {
      setErroDoc('Arquivo maior que 10 MB. Envie um arquivo menor.');
      return;
    }

    const formData = new FormData();
    formData.append('arquivo', arquivo);
    formData.append('tipo', tipoDoc);

    setEnviandoDoc(true);
    try {
      await api.upload(`/clientes/${id}/documentos`, formData);
      if (inputRef.current) inputRef.current.value = '';
      carregar();
    } catch (err) {
      setErroDoc(err instanceof ApiError ? err.message : 'Não foi possível enviar o documento.');
    } finally {
      setEnviandoDoc(false);
    }
  }

  async function handleClassificacaoManual(valor: string) {
    if (!id) return;
    setSalvandoClassificacao(true);
    try {
      await api.patch(`/clientes/${id}/classificacao`, {
        classificacaoManual: valor === '' ? null : (valor as ClassificacaoCliente),
      });
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível atualizar a classificação.');
    } finally {
      setSalvandoClassificacao(false);
    }
  }

  async function handleExcluir() {
    if (!id || !cliente) return;
    const temEmprestimos = (cliente.emprestimos?.length ?? 0) > 0;
    const aviso = temEmprestimos
      ? `"${cliente.nomeCompleto}" tem empréstimo(s) registrado(s). Excluir o cliente também apaga esse histórico. Essa ação não pode ser desfeita. Deseja continuar?`
      : `Excluir "${cliente.nomeCompleto}"? Essa ação não pode ser desfeita.`;
    if (!confirm(aviso)) return;

    setExcluindo(true);
    try {
      await api.delete(`/clientes/${id}`);
      navigate('/clientes');
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível excluir o cliente.');
      setExcluindo(false);
    }
  }

  async function handleDownloadDocumento(documentoId: string, nomeOriginal: string) {
    try {
      await api.download(`/documentos/${documentoId}/download`, nomeOriginal);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível baixar o documento.');
    }
  }

  if (carregando) {
    return <p className="text-gray-500 dark:text-gray-400">Carregando cliente...</p>;
  }

  if (erro || !cliente) {
    return <p className="text-red-600 dark:text-red-400">{erro || 'Cliente não encontrado.'}</p>;
  }

  const resumo = cliente.resumoFinanceiro;
  const ultimaAlteracao = alteracoes[0];
  const mostrarAvisoAlteracao = cadastroAlteradoRecentemente(cliente.dadosAlteradosEm);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/clientes" className="text-sm text-brand-600 dark:text-brand-200 hover:underline">
            ← Voltar para clientes
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-900 dark:text-gray-100">{cliente.nomeCompleto}</h1>
            {cliente.classificacao && (
              <ClassificacaoBadge
                classificacao={cliente.classificacao}
                label={classificacaoClienteLabel[cliente.classificacao]}
              />
            )}
          </div>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Código #{cliente.codigo} · CPF {cliente.cpf}
            {cliente.carteira && ` · Carteira ${cliente.carteira.nome}`}
          </p>
          <CadastradoPor usuario={cliente.criadoPor} data={cliente.createdAt} className="mt-0.5" />
        </div>

        <div className="flex items-start gap-3">
          {podeEditar && (
            <button
              onClick={() => setEditando(true)}
              className="flex items-center gap-1.5 self-end rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-sm font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              <IconPencil className="h-4 w-4" />
              Editar cadastro
            </button>
          )}
          {usuario?.role === 'ADMIN' && (
            <>
              <div className="text-right">
                <label className="mb-1 block text-xs font-medium text-gray-500 dark:text-gray-400">Classificação manual</label>
                <select
                  disabled={salvandoClassificacao}
                  value={cliente.classificacaoManual ?? ''}
                  onChange={(e) => handleClassificacaoManual(e.target.value)}
                  className="rounded-lg border border-gray-300 dark:border-gray-700 px-2.5 py-1.5 text-sm disabled:opacity-60"
                >
                  <option value="">Automática ({classificacaoClienteLabel[cliente.classificacaoAutomatica ?? 'NEUTRO']})</option>
                  <option value="BOM">Forçar: Bom cliente</option>
                  <option value="RUIM">Forçar: Cliente ruim</option>
                  <option value="NEUTRO">Forçar: Neutro</option>
                </select>
              </div>
              <button
                onClick={handleExcluir}
                disabled={excluindo}
                title="Excluir cliente"
                className="flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-800/60 px-3 py-1.5 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/20 disabled:opacity-60"
              >
                <IconTrash className="h-4 w-4" />
                {excluindo ? 'Excluindo...' : 'Excluir'}
              </button>
            </>
          )}
        </div>
      </div>

      {mostrarAvisoAlteracao && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-200">
          <p className="font-semibold">
            Cadastro alterado em {formatDataHora(cliente.dadosAlteradosEm)}
            {ultimaAlteracao?.usuario?.nome && ` por ${ultimaAlteracao.usuario.nome}`}
          </p>
          {ultimaAlteracao && ultimaAlteracao.camposAlterados.length > 0 && (
            <p className="mt-0.5">
              Mudou: {ultimaAlteracao.camposAlterados.map((c) => campoClienteLabel[c] ?? c).join(', ')}
              {ultimaAlteracao.motivo && ` — ${ultimaAlteracao.motivo}`}
            </p>
          )}
          <p className="mt-0.5 text-xs text-amber-700 dark:text-amber-300/80">
            Confira os dados abaixo antes de cobrar. Detalhes no histórico de alterações, no fim da página.
          </p>
        </div>
      )}

      {resumo && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="text-xs text-gray-500 dark:text-gray-400">Total emprestado</p>
            <p className="text-lg font-semibold">{formatMoeda(resumo.totalEmprestado)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="text-xs text-gray-500 dark:text-gray-400">Total pago</p>
            <p className="text-lg font-semibold text-emerald-600 dark:text-emerald-400">{formatMoeda(resumo.totalPago)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="text-xs text-gray-500 dark:text-gray-400">Em aberto</p>
            <p className="text-lg font-semibold">{formatMoeda(resumo.totalEmAberto)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="text-xs text-gray-500 dark:text-gray-400">Parcelas pagas</p>
            <p className="text-lg font-semibold">{resumo.parcelasPagas}</p>
          </div>
          <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
            <p className="text-xs text-gray-500 dark:text-gray-400">Parcelas atrasadas</p>
            <p className="text-lg font-semibold text-red-600 dark:text-red-400">{resumo.parcelasAtrasadas}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Dados pessoais e contato</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-gray-500 dark:text-gray-400">Telefone</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.telefone || '-'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">WhatsApp</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.whatsapp || '-'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">E-mail</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.email || '-'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">Profissão</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.profissao || '-'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">Renda</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.renda ? formatMoeda(cliente.renda) : '-'}</dd>
            <dt className="text-gray-500 dark:text-gray-400">Endereço</dt>
            <dd className="text-gray-900 dark:text-gray-100">
              {[cliente.endereco, cliente.numero, cliente.complemento, cliente.bairro].filter(Boolean).join(', ') || '-'}
            </dd>
            <dt className="text-gray-500 dark:text-gray-400">Cidade/UF</dt>
            <dd className="text-gray-900 dark:text-gray-100">
              {[cliente.cidade, cliente.estado].filter(Boolean).join('/') || '-'}
              {cliente.cep && ` · CEP ${cliente.cep}`}
            </dd>
            <dt className="text-gray-500 dark:text-gray-400">Veículo</dt>
            <dd className="text-gray-900 dark:text-gray-100">{cliente.veiculo || '-'}</dd>
          </dl>
          {cliente.observacoes && (
            <p className="mt-3 rounded-lg bg-gray-50 dark:bg-gray-800 p-3 text-sm text-gray-600 dark:text-gray-400">{cliente.observacoes}</p>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Documentos</h2>
          {podeAnexarDocumento && (
            <div className="mb-4 flex flex-wrap items-center gap-2">
              <select
                value={tipoDoc}
                onChange={(e) => setTipoDoc(e.target.value as TipoDocumento)}
                className="rounded-lg border border-gray-300 dark:border-gray-700 px-2 py-1.5 text-sm"
              >
                {TIPOS_DOCUMENTO.map((t) => (
                  <option key={t} value={t}>
                    {tipoDocumentoLabel[t]}
                  </option>
                ))}
              </select>
              <input
                ref={inputRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
                className="text-sm"
              />
              <button
                onClick={handleUpload}
                disabled={enviandoDoc}
                className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                <IconUpload className="h-4 w-4" />
                {enviandoDoc ? 'Enviando...' : 'Anexar'}
              </button>
            </div>
          )}

          {erroDoc && <p className="mb-3 text-sm text-red-600 dark:text-red-400">{erroDoc}</p>}

          {cliente.documentos && cliente.documentos.length > 0 ? (
            <ul className="space-y-2">
              {cliente.documentos.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between rounded-lg border border-gray-100 dark:border-gray-800 px-3 py-2 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <IconFileText className="h-4 w-4 flex-shrink-0 text-gray-400 dark:text-gray-500" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-800 dark:text-gray-200">{tipoDocumentoLabel[doc.tipo]}</p>
                      <p className="truncate text-xs text-gray-500 dark:text-gray-400">
                        {doc.nomeOriginal}
                        {doc.enviadoPor?.nome && ` · enviado por ${doc.enviadoPor.nome}`}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadDocumento(doc.id, doc.nomeOriginal)}
                    className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                  >
                    <IconDownload className="h-3.5 w-3.5" />
                    Baixar
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-400 dark:text-gray-500">Nenhum documento anexado ainda.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Empréstimos</h2>
          {podeCriarEmprestimo && (
            <Link
              to={`/emprestimos/novo?clienteId=${cliente.id}`}
              className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
            >
              + Novo empréstimo
            </Link>
          )}
        </div>
        {cliente.emprestimos && cliente.emprestimos.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500 dark:text-gray-400">
              <tr>
                <th className="py-2">Nº</th>
                <th className="py-2">Contratação</th>
                <th className="py-2">Valor liberado</th>
                <th className="py-2">Status</th>
                <th className="py-2">Cadastrado por</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {cliente.emprestimos.map((emp) => (
                <tr key={emp.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="py-2">
                    <Link to={`/emprestimos/${emp.id}`} className="font-medium text-brand-600 dark:text-brand-200 hover:underline">
                      #{emp.numero}
                    </Link>
                  </td>
                  <td className="py-2 text-gray-600 dark:text-gray-400">{formatData(emp.dataContratacao)}</td>
                  <td className="py-2 text-gray-600 dark:text-gray-400">{formatMoeda(emp.valorLiberado)}</td>
                  <td className="py-2">
                    <StatusBadge status={emp.status} label={statusEmprestimoLabel[emp.status]} />
                  </td>
                  <td className="py-2 text-gray-600 dark:text-gray-400">{emp.criadoPor?.nome ?? '—'}</td>
                  <td className="py-2 text-right">
                    {podeCriarEmprestimo && emp.status === 'QUITADO' && (
                      <Link
                        to={`/emprestimos/novo?clienteId=${cliente.id}&renovarDeId=${emp.id}`}
                        className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                      >
                        Renovar
                      </Link>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-gray-400 dark:text-gray-500">Nenhum empréstimo registrado.</p>
        )}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-5 shadow-sm">
        <h2 className="mb-3 text-sm font-semibold text-gray-700 dark:text-gray-300">Histórico de alterações do cadastro</h2>
        {alteracoes.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">Nenhuma alteração desde o cadastro.</p>
        ) : (
          <ul className="space-y-3">
            {alteracoes.map((alt) => (
              <li key={alt.id} className="rounded-lg border border-gray-100 dark:border-gray-800 px-3 py-2 text-sm">
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  {formatDataHora(alt.data)}
                  {alt.usuario?.nome && ` · ${alt.usuario.nome}`}
                </p>
                {alt.motivo && <p className="mt-0.5 font-medium text-gray-800 dark:text-gray-200">{alt.motivo}</p>}
                {alt.alteracoes ? (
                  <ul className="mt-1 space-y-0.5">
                    {alt.alteracoes.map((a) => (
                      <li key={a.campo} className="text-gray-700 dark:text-gray-300">
                        <span className="font-medium">{campoClienteLabel[a.campo] ?? a.campo}:</span>{' '}
                        <span className="text-gray-400 line-through dark:text-gray-500">{valorHistorico(a.campo, a.antes)}</span>
                        {' → '}
                        <span>{valorHistorico(a.campo, a.depois)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-gray-700 dark:text-gray-300">
                    Campos: {alt.camposAlterados.map((c) => campoClienteLabel[c] ?? c).join(', ') || '-'}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {editando && (
        <ClienteFormModal
          cliente={cliente}
          carteiras={carteiras}
          podeEscolherCarteira={usuario?.role === 'ADMIN'}
          onFechar={() => setEditando(false)}
          onSalvo={() => {
            setEditando(false);
            carregar();
          }}
        />
      )}
    </div>
  );
}
