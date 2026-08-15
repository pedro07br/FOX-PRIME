import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { formatData, formatMoeda, statusEmprestimoLabel, tipoDocumentoLabel, classificacaoClienteLabel } from '../lib/format';
import { StatusBadge, ClassificacaoBadge } from '../components/StatusBadge';
import { IconDownload, IconFileText, IconUpload } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import type { Cliente, ClassificacaoCliente, TipoDocumento } from '../types';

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
  const { usuario } = useAuth();
  const [cliente, setCliente] = useState<Cliente | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [tipoDoc, setTipoDoc] = useState<TipoDocumento>('IDENTIFICACAO');
  const [enviandoDoc, setEnviandoDoc] = useState(false);
  const [erroDoc, setErroDoc] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvandoClassificacao, setSalvandoClassificacao] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function carregar() {
    if (!id) return;
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Cliente>(`/clientes/${id}`);
      setCliente(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar o cliente.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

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

  async function handleDownloadDocumento(documentoId: string, nomeOriginal: string) {
    try {
      await api.download(`/documentos/${documentoId}/download`, nomeOriginal);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível baixar o documento.');
    }
  }

  if (carregando) {
    return <p className="text-gray-500">Carregando cliente...</p>;
  }

  if (erro || !cliente) {
    return <p className="text-red-600">{erro || 'Cliente não encontrado.'}</p>;
  }

  const resumo = cliente.resumoFinanceiro;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/clientes" className="text-sm text-brand-600 hover:underline">
            ← Voltar para clientes
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold text-gray-900">{cliente.nomeCompleto}</h1>
            {cliente.classificacao && (
              <ClassificacaoBadge
                classificacao={cliente.classificacao}
                label={classificacaoClienteLabel[cliente.classificacao]}
              />
            )}
          </div>
          <p className="text-sm text-gray-500">
            Código #{cliente.codigo} · CPF {cliente.cpf}
          </p>
        </div>

        {usuario?.role === 'ADMIN' && (
          <div className="text-right">
            <label className="mb-1 block text-xs font-medium text-gray-500">Classificação manual</label>
            <select
              disabled={salvandoClassificacao}
              value={cliente.classificacaoManual ?? ''}
              onChange={(e) => handleClassificacaoManual(e.target.value)}
              className="rounded-lg border border-gray-300 px-2.5 py-1.5 text-sm disabled:opacity-60"
            >
              <option value="">Automática ({classificacaoClienteLabel[cliente.classificacaoAutomatica ?? 'NEUTRO']})</option>
              <option value="BOM">Forçar: Bom cliente</option>
              <option value="RUIM">Forçar: Cliente ruim</option>
              <option value="NEUTRO">Forçar: Neutro</option>
            </select>
          </div>
        )}
      </div>

      {resumo && (
        <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">Total emprestado</p>
            <p className="text-lg font-semibold">{formatMoeda(resumo.totalEmprestado)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">Total pago</p>
            <p className="text-lg font-semibold text-emerald-600">{formatMoeda(resumo.totalPago)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">Em aberto</p>
            <p className="text-lg font-semibold">{formatMoeda(resumo.totalEmAberto)}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">Parcelas pagas</p>
            <p className="text-lg font-semibold">{resumo.parcelasPagas}</p>
          </div>
          <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
            <p className="text-xs text-gray-500">Parcelas atrasadas</p>
            <p className="text-lg font-semibold text-red-600">{resumo.parcelasAtrasadas}</p>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Dados pessoais e contato</h2>
          <dl className="grid grid-cols-2 gap-y-2 text-sm">
            <dt className="text-gray-500">Telefone</dt>
            <dd className="text-gray-900">{cliente.telefone || '-'}</dd>
            <dt className="text-gray-500">WhatsApp</dt>
            <dd className="text-gray-900">{cliente.whatsapp || '-'}</dd>
            <dt className="text-gray-500">E-mail</dt>
            <dd className="text-gray-900">{cliente.email || '-'}</dd>
            <dt className="text-gray-500">Profissão</dt>
            <dd className="text-gray-900">{cliente.profissao || '-'}</dd>
            <dt className="text-gray-500">Renda</dt>
            <dd className="text-gray-900">{cliente.renda ? formatMoeda(cliente.renda) : '-'}</dd>
            <dt className="text-gray-500">Endereço</dt>
            <dd className="text-gray-900">
              {[cliente.endereco, cliente.numero, cliente.bairro].filter(Boolean).join(', ') || '-'}
            </dd>
            <dt className="text-gray-500">Cidade/UF</dt>
            <dd className="text-gray-900">
              {[cliente.cidade, cliente.estado].filter(Boolean).join('/') || '-'}
            </dd>
          </dl>
          {cliente.observacoes && (
            <p className="mt-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-600">{cliente.observacoes}</p>
          )}
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-sm font-semibold text-gray-700">Documentos</h2>
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <select
              value={tipoDoc}
              onChange={(e) => setTipoDoc(e.target.value as TipoDocumento)}
              className="rounded-lg border border-gray-300 px-2 py-1.5 text-sm"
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

          {erroDoc && <p className="mb-3 text-sm text-red-600">{erroDoc}</p>}

          {cliente.documentos && cliente.documentos.length > 0 ? (
            <ul className="space-y-2">
              {cliente.documentos.map((doc) => (
                <li key={doc.id} className="flex items-center justify-between rounded-lg border border-gray-100 px-3 py-2 text-sm">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <IconFileText className="h-4 w-4 flex-shrink-0 text-gray-400" />
                    <div className="min-w-0">
                      <p className="truncate font-medium text-gray-800">{tipoDocumentoLabel[doc.tipo]}</p>
                      <p className="truncate text-xs text-gray-500">{doc.nomeOriginal}</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDownloadDocumento(doc.id, doc.nomeOriginal)}
                    className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
                  >
                    <IconDownload className="h-3.5 w-3.5" />
                    Baixar
                  </button>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-400">Nenhum documento anexado ainda.</p>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-gray-700">Empréstimos</h2>
          <Link
            to={`/emprestimos/novo?clienteId=${cliente.id}`}
            className="text-xs font-medium text-brand-600 hover:underline"
          >
            + Novo empréstimo
          </Link>
        </div>
        {cliente.emprestimos && cliente.emprestimos.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="py-2">Nº</th>
                <th className="py-2">Contratação</th>
                <th className="py-2">Valor liberado</th>
                <th className="py-2">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {cliente.emprestimos.map((emp) => (
                <tr key={emp.id} className="hover:bg-gray-50">
                  <td className="py-2">
                    <Link to={`/emprestimos/${emp.id}`} className="font-medium text-brand-600 hover:underline">
                      #{emp.numero}
                    </Link>
                  </td>
                  <td className="py-2 text-gray-600">{formatData(emp.dataContratacao)}</td>
                  <td className="py-2 text-gray-600">{formatMoeda(emp.valorLiberado)}</td>
                  <td className="py-2">
                    <StatusBadge status={emp.status} label={statusEmprestimoLabel[emp.status]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-gray-400">Nenhum empréstimo registrado.</p>
        )}
      </div>
    </div>
  );
}
