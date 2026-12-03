import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import {
  formatData,
  formatDataHora,
  formatMoeda,
  formaPagamentoLabel,
  statusEmprestimoLabel,
  statusParcelaLabel,
  tipoContratoLabel,
  tipoDocumentoLabel,
  agoraLocalInput,
  formatTaxaJuros,
  hojeLocalISO,
} from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { IconAlertTriangle, IconDownload, IconUpload } from '../components/icons';
import { useAuth } from '../context/AuthContext';
import { CadastroAlteradoBadge } from '../components/CadastroAlteradoBadge';
import { CadastradoPor } from '../components/CadastradoPor';
import { pode } from '../lib/permissoes';
import type { Emprestimo, FormaPagamento, Parcela } from '../types';

function ModalPagamento({
  parcela,
  onFechar,
  onSalvo,
}: {
  parcela: Parcela;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const saldoDevedor = Number(parcela.valorAtualizado) - Number(parcela.valorPago);
  const [valorPago, setValorPago] = useState(saldoDevedor.toFixed(2));
  const [dataPagamento, setDataPagamento] = useState(() => agoraLocalInput());
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('PIX');
  const [observacao, setObservacao] = useState('');
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvando(true);
    try {
      const formData = new FormData();
      formData.append('parcelaId', parcela.id);
      formData.append('valorPago', valorPago);
      formData.append('dataPagamento', new Date(dataPagamento).toISOString());
      formData.append('formaPagamento', formaPagamento);
      if (observacao) formData.append('observacao', observacao);
      if (arquivo) formData.append('arquivo', arquivo);

      await api.upload('/pagamentos', formData);
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível registrar o pagamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-gray-900 p-6 shadow-lg">
        <h2 className="mb-1 text-lg font-semibold text-gray-900 dark:text-gray-100">Registrar pagamento</h2>
        <p className="mb-4 text-sm text-gray-500 dark:text-gray-400">
          Parcela {parcela.numero} · Saldo devedor: {formatMoeda(saldoDevedor)}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Valor pago (R$)</label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={valorPago}
              onChange={(e) => setValorPago(e.target.value)}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Data e horário do pagamento</label>
            <input
              required
              type="datetime-local"
              value={dataPagamento}
              onChange={(e) => setDataPagamento(e.target.value)}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">Forma de pagamento</label>
            <select
              value={formaPagamento}
              onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento)}
              className="w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
            >
              {Object.entries(formaPagamentoLabel).map(([valor, label]) => (
                <option key={valor} value={valor}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Observação <span className="font-normal text-gray-400 dark:text-gray-500">(ex: quem pagou, se não foi o próprio cliente)</span>
            </label>
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              rows={2}
              placeholder="Ex: pago pela mãe do cliente"
              className="w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Comprovante <span className="font-normal text-gray-400 dark:text-gray-500">(opcional)</span>
            </label>
            <input
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"
              onChange={(e) => setArquivo(e.target.files?.[0] ?? null)}
              className="block w-full text-sm text-gray-600 dark:text-gray-400 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 dark:file:bg-gray-800 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-gray-700 dark:file:text-gray-300 hover:file:bg-gray-200 dark:hover:file:bg-gray-700"
            />
          </div>

          {erro && <p className="text-sm text-red-600 dark:text-red-400">{erro}</p>}

          <div className="flex justify-end gap-2 pt-2">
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
              {salvando ? 'Salvando...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PainelLiberacao({
  emprestimoId,
  dataContratacao,
  onAtivado,
}: {
  emprestimoId: string;
  dataContratacao: string;
  onAtivado: () => void;
}) {
  // Dia em que o dinheiro saiu. Padrão: hoje. Num contrato antigo cadastrado
  // agora, informe o dia real — senão os vencimentos são empurrados como se
  // o dinheiro tivesse saído hoje.
  const contratadoEm = dataContratacao.slice(0, 10);
  const [dataLiberacao, setDataLiberacao] = useState(() => {
    const hoje = hojeLocalISO();
    return hoje < contratadoEm ? contratadoEm : hoje;
  });
  const [erro, setErro] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    const arquivo = inputRef.current?.files?.[0];
    if (!arquivo) {
      setErro('Selecione o arquivo do comprovante.');
      return;
    }
    setErro(null);
    setEnviando(true);
    try {
      const formData = new FormData();
      formData.append('arquivo', arquivo);
      formData.append('dataLiberacao', dataLiberacao);
      await api.upload(`/emprestimos/${emprestimoId}/comprovante`, formData);
      onAtivado();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível anexar o comprovante.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 p-4">
      <IconAlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600 dark:text-amber-400" />
      <div className="flex-1">
        <p className="font-medium text-amber-900 dark:text-amber-200">Empréstimo pendente de liberação</p>
        <p className="mt-0.5 text-sm text-amber-800 dark:text-amber-300">
          Anexe o comprovante (print ou PDF) de que o valor foi enviado ao cliente para ativar este empréstimo.
        </p>
        <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            className="text-sm text-amber-900 dark:text-amber-200 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-amber-700"
          />
          <label className="flex items-center gap-1.5 text-sm text-amber-900 dark:text-amber-200">
            Dinheiro enviado em
            <input
              type="date"
              required
              value={dataLiberacao}
              min={contratadoEm}
              max={hojeLocalISO()}
              onChange={(e) => setDataLiberacao(e.target.value)}
              className="rounded-lg border border-amber-300 dark:border-amber-700 bg-white dark:bg-gray-900 px-2 py-1 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={enviando}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            <IconUpload className="h-3.5 w-3.5" />
            {enviando ? 'Enviando...' : 'Anexar e ativar'}
          </button>
        </form>
        {erro && <p className="mt-2 text-sm text-red-600 dark:text-red-400">{erro}</p>}
      </div>
    </div>
  );
}

export default function EmprestimoDetalhe() {
  const { id } = useParams<{ id: string }>();
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';
  const podeRegistrarPagamento = pode.registrarPagamento(usuario?.role);
  const podeCriarEmprestimo = pode.criarEmprestimo(usuario?.role);
  const podeLiberar = pode.anexarComprovanteLiberacao(usuario?.role);
  const [emprestimo, setEmprestimo] = useState<Emprestimo | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [parcelaSelecionada, setParcelaSelecionada] = useState<Parcela | null>(null);

  async function carregar() {
    if (!id) return;
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<Emprestimo>(`/emprestimos/${id}`);
      setEmprestimo(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar o empréstimo.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleCancelar() {
    if (!id || !confirm('Cancelar este empréstimo?')) return;
    try {
      await api.patch(`/emprestimos/${id}/status`, { status: 'CANCELADO' });
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível cancelar o empréstimo.');
    }
  }

  async function handleDownloadComprovante(documentoId: string, nomeOriginal: string) {
    try {
      await api.download(`/documentos/${documentoId}/download`, nomeOriginal);
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível baixar o arquivo.');
    }
  }

  if (carregando) {
    return <p className="text-gray-500 dark:text-gray-400">Carregando empréstimo...</p>;
  }

  if (erro || !emprestimo) {
    return <p className="text-red-600 dark:text-red-400">{erro || 'Empréstimo não encontrado.'}</p>;
  }

  // Quem liberou = quem anexou o PRIMEIRO comprovante de liberação (o que
  // ativou o contrato). A lista vem do mais novo pro mais antigo.
  const comprovanteLiberacao = [...(emprestimo.documentos ?? [])]
    .reverse()
    .find((d) => d.tipo === 'COMPROVANTE_LIBERACAO');

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <Link to="/emprestimos" className="text-sm text-brand-600 dark:text-brand-200 hover:underline">
            ← Voltar para empréstimos
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-gray-900 dark:text-gray-100">Empréstimo #{emprestimo.numero}</h1>
          <p className="text-sm text-gray-500 dark:text-gray-400">
            Cliente:{' '}
            <Link to={`/clientes/${emprestimo.clienteId}`} className="text-brand-600 dark:text-brand-200 hover:underline">
              {emprestimo.cliente?.nomeCompleto}
            </Link>
            <CadastroAlteradoBadge data={emprestimo.cliente?.dadosAlteradosEm} />
            {' · '}
            {tipoContratoLabel[emprestimo.tipoContrato] ?? emprestimo.tipoContrato}
            {emprestimo.pacote && ` · Pacote: ${emprestimo.pacote.nome}`}
          </p>
          <CadastradoPor usuario={emprestimo.criadoPor} data={emprestimo.createdAt} className="mt-0.5" />
          {comprovanteLiberacao && (
            <CadastradoPor
              rotulo="Liberado por"
              usuario={comprovanteLiberacao.enviadoPor}
              data={emprestimo.dataLiberacao ?? comprovanteLiberacao.createdAt}
              className="mt-0.5"
            />
          )}
          {emprestimo.renovadoDe && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Renovação do empréstimo{' '}
              <Link to={`/emprestimos/${emprestimo.renovadoDe.id}`} className="text-brand-600 dark:text-brand-200 hover:underline">
                #{emprestimo.renovadoDe.numero}
              </Link>
            </p>
          )}
          {emprestimo.renovacoes && emprestimo.renovacoes.length > 0 && (
            <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
              Renovado em:{' '}
              {emprestimo.renovacoes.map((r, i) => (
                <span key={r.id}>
                  {i > 0 && ', '}
                  <Link to={`/emprestimos/${r.id}`} className="text-brand-600 dark:text-brand-200 hover:underline">
                    #{r.numero}
                  </Link>
                </span>
              ))}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={emprestimo.status} label={statusEmprestimoLabel[emprestimo.status]} />
          {podeCriarEmprestimo && emprestimo.status === 'QUITADO' && (!emprestimo.renovacoes || emprestimo.renovacoes.length === 0) && (
            <Link
              to={`/emprestimos/novo?clienteId=${emprestimo.clienteId}&renovarDeId=${emprestimo.id}`}
              className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-700"
            >
              Renovar empréstimo
            </Link>
          )}
          {isAdmin && emprestimo.status !== 'CANCELADO' && emprestimo.status !== 'QUITADO' && (
            <button
              onClick={handleCancelar}
              className="rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-1.5 text-xs text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800"
            >
              Cancelar empréstimo
            </button>
          )}
        </div>
      </div>

      {emprestimo.status === 'EM_ANALISE' &&
        (podeLiberar ? (
          <PainelLiberacao
            emprestimoId={emprestimo.id}
            dataContratacao={emprestimo.dataContratacao}
            onAtivado={carregar}
          />
        ) : (
          <div className="rounded-xl border border-amber-200 dark:border-amber-800/60 bg-amber-50 dark:bg-amber-900/20 p-4 text-sm text-amber-900 dark:text-amber-200">
            <p className="font-medium">Empréstimo pendente de liberação</p>
            <p className="mt-0.5 text-amber-800 dark:text-amber-300">
              Aguardando a equipe de Liberação anexar o comprovante de que o valor foi enviado ao cliente.
            </p>
          </div>
        ))}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Valor liberado</p>
          <p className="text-lg font-semibold">{formatMoeda(emprestimo.valorLiberado)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Valor total (principal + juros)</p>
          <p className="text-lg font-semibold">{formatMoeda(emprestimo.valorTotal)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Parcelas</p>
          <p className="text-lg font-semibold">
            {emprestimo.quantidadeParcelas}x de {formatMoeda(emprestimo.valorParcela)}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-4 shadow-sm">
          <p className="text-xs text-gray-500 dark:text-gray-400">Taxa de juros</p>
          <p className="text-lg font-semibold">
            {formatTaxaJuros(emprestimo.taxaJuros, emprestimo.tipoJuros)}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Cronograma de parcelas</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800 text-left text-xs uppercase text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-2">Nº</th>
              <th className="px-4 py-2">Vencimento</th>
              <th className="px-4 py-2">Valor previsto</th>
              <th className="px-4 py-2">Juros de atraso</th>
              <th className="px-4 py-2">Valor pago</th>
              <th className="px-4 py-2">Status</th>
              <th className="px-4 py-2"></th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {emprestimo.parcelas?.map((parcela) => (
              <tr key={parcela.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                <td className="px-4 py-2">{parcela.numero}</td>
                <td className="px-4 py-2 text-gray-600 dark:text-gray-400">
                  {formatData(parcela.dataVencimento)} às {parcela.horaLimite}
                </td>
                <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formatMoeda(parcela.valorPrevisto)}</td>
                <td className="px-4 py-2 text-gray-600 dark:text-gray-400">
                  {Number(parcela.jurosAtraso) > 0 ? (
                    <>
                      {formatMoeda(parcela.jurosAtraso)}
                      <span className="block text-xs text-gray-400 dark:text-gray-500">
                        {parcela.diasAtraso > 0
                          ? `${parcela.diasAtraso} dia(s) em atraso`
                          : parcela.horasAtraso > 0
                            ? `${parcela.horasAtraso}h em atraso hoje`
                            : null}
                      </span>
                    </>
                  ) : (
                    '-'
                  )}
                </td>
                <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formatMoeda(parcela.valorPago)}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={parcela.status} label={statusParcelaLabel[parcela.status]} />
                </td>
                <td className="px-4 py-2 text-right">
                  {podeRegistrarPagamento && parcela.status !== 'PAGO' && parcela.status !== 'CANCELADO' && (
                    <button
                      onClick={() => setParcelaSelecionada(parcela)}
                      className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                    >
                      Registrar pagamento
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-3">
          <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Histórico de pagamentos</h2>
        </div>
        {emprestimo.pagamentos && emprestimo.pagamentos.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 dark:bg-gray-800 text-left text-xs uppercase text-gray-500 dark:text-gray-400">
              <tr>
                <th className="px-4 py-2">Data</th>
                <th className="px-4 py-2">Valor</th>
                <th className="px-4 py-2">Forma</th>
                <th className="px-4 py-2">Observação</th>
                <th className="px-4 py-2">Registrado por</th>
                <th className="px-4 py-2">Comprovante</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {emprestimo.pagamentos.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formatData(p.dataPagamento)}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formatMoeda(p.valorPago)}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{formaPagamentoLabel[p.formaPagamento]}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{p.observacao || '-'}</td>
                  <td className="px-4 py-2 text-gray-600 dark:text-gray-400">{p.registradoPor?.nome || '-'}</td>
                  <td className="px-4 py-2">
                    {p.documentos && p.documentos.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => handleDownloadComprovante(p.documentos![0].id, p.documentos![0].nomeOriginal)}
                        className="flex items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                      >
                        <IconDownload className="h-3.5 w-3.5" />
                        Baixar
                      </button>
                    ) : (
                      <span className="text-xs text-gray-400 dark:text-gray-500">-</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-4 text-sm text-gray-400 dark:text-gray-500">Nenhum pagamento registrado ainda.</p>
        )}
      </div>

      {emprestimo.documentos && emprestimo.documentos.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
          <div className="border-b border-gray-100 dark:border-gray-800 px-5 py-3">
            <h2 className="text-sm font-semibold text-gray-700 dark:text-gray-300">Comprovantes anexados</h2>
          </div>
          <ul className="divide-y divide-gray-100 dark:divide-gray-800">
            {emprestimo.documentos.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-gray-800 dark:text-gray-200">{tipoDocumentoLabel[doc.tipo] ?? doc.tipo}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    {doc.nomeOriginal} · {formatDataHora(doc.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadComprovante(doc.id, doc.nomeOriginal)}
                  className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                >
                  <IconDownload className="h-3.5 w-3.5" />
                  Baixar
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}

      {parcelaSelecionada && (
        <ModalPagamento
          parcela={parcelaSelecionada}
          onFechar={() => setParcelaSelecionada(null)}
          onSalvo={() => {
            setParcelaSelecionada(null);
            carregar();
          }}
        />
      )}
    </div>
  );
}
