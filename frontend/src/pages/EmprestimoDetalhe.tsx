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
} from '../lib/format';
import { StatusBadge } from '../components/StatusBadge';
import { IconAlertTriangle, IconDownload, IconUpload } from '../components/icons';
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
  const [dataPagamento, setDataPagamento] = useState(new Date().toISOString().slice(0, 16));
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('PIX');
  const [observacao, setObservacao] = useState('');
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvando(true);
    try {
      await api.post('/pagamentos', {
        parcelaId: parcela.id,
        valorPago: Number(valorPago),
        dataPagamento: new Date(dataPagamento).toISOString(),
        formaPagamento,
        observacao: observacao || undefined,
      });
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível registrar o pagamento.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4">
      <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-lg">
        <h2 className="mb-1 text-lg font-semibold text-gray-900">Registrar pagamento</h2>
        <p className="mb-4 text-sm text-gray-500">
          Parcela {parcela.numero} · Saldo devedor: {formatMoeda(saldoDevedor)}
        </p>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Valor pago (R$)</label>
            <input
              required
              type="number"
              step="0.01"
              min="0.01"
              value={valorPago}
              onChange={(e) => setValorPago(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Data e horário do pagamento</label>
            <input
              required
              type="datetime-local"
              value={dataPagamento}
              onChange={(e) => setDataPagamento(e.target.value)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Forma de pagamento</label>
            <select
              value={formaPagamento}
              onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento)}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            >
              {Object.entries(formaPagamentoLabel).map(([valor, label]) => (
                <option key={valor} value={valor}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="mb-1 block text-sm font-medium text-gray-700">Observação</label>
            <textarea
              value={observacao}
              onChange={(e) => setObservacao(e.target.value)}
              rows={2}
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
            />
          </div>

          {erro && <p className="text-sm text-red-600">{erro}</p>}

          <div className="flex justify-end gap-2 pt-2">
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
              {salvando ? 'Salvando...' : 'Confirmar pagamento'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PainelLiberacao({ emprestimoId, onAtivado }: { emprestimoId: string; onAtivado: () => void }) {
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
      await api.upload(`/emprestimos/${emprestimoId}/comprovante`, formData);
      onAtivado();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível anexar o comprovante.');
    } finally {
      setEnviando(false);
    }
  }

  return (
    <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
      <IconAlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-amber-600" />
      <div className="flex-1">
        <p className="font-medium text-amber-900">Empréstimo pendente de liberação</p>
        <p className="mt-0.5 text-sm text-amber-800">
          Anexe o comprovante (print ou PDF) de que o valor foi enviado ao cliente para ativar este empréstimo.
        </p>
        <form onSubmit={handleSubmit} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.jpg,.jpeg,.png,.webp"
            className="text-sm text-amber-900 file:mr-3 file:rounded-lg file:border-0 file:bg-amber-600 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-amber-700"
          />
          <button
            type="submit"
            disabled={enviando}
            className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            <IconUpload className="h-3.5 w-3.5" />
            {enviando ? 'Enviando...' : 'Anexar e ativar'}
          </button>
        </form>
        {erro && <p className="mt-2 text-sm text-red-600">{erro}</p>}
      </div>
    </div>
  );
}

export default function EmprestimoDetalhe() {
  const { id } = useParams<{ id: string }>();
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
    return <p className="text-gray-500">Carregando empréstimo...</p>;
  }

  if (erro || !emprestimo) {
    return <p className="text-red-600">{erro || 'Empréstimo não encontrado.'}</p>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <Link to="/emprestimos" className="text-sm text-brand-600 hover:underline">
            ← Voltar para empréstimos
          </Link>
          <h1 className="mt-1 text-2xl font-semibold text-gray-900">Empréstimo #{emprestimo.numero}</h1>
          <p className="text-sm text-gray-500">
            Cliente:{' '}
            <Link to={`/clientes/${emprestimo.clienteId}`} className="text-brand-600 hover:underline">
              {emprestimo.cliente?.nomeCompleto}
            </Link>
            {' · '}
            {tipoContratoLabel[emprestimo.tipoContrato] ?? emprestimo.tipoContrato}
            {emprestimo.pacote && ` · Pacote: ${emprestimo.pacote.nome}`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={emprestimo.status} label={statusEmprestimoLabel[emprestimo.status]} />
          {emprestimo.status !== 'CANCELADO' && emprestimo.status !== 'QUITADO' && (
            <button
              onClick={handleCancelar}
              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-50"
            >
              Cancelar empréstimo
            </button>
          )}
        </div>
      </div>

      {emprestimo.status === 'EM_ANALISE' && (
        <PainelLiberacao emprestimoId={emprestimo.id} onAtivado={carregar} />
      )}

      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">Valor liberado</p>
          <p className="text-lg font-semibold">{formatMoeda(emprestimo.valorLiberado)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">Valor total (principal + juros)</p>
          <p className="text-lg font-semibold">{formatMoeda(emprestimo.valorTotal)}</p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">Parcelas</p>
          <p className="text-lg font-semibold">
            {emprestimo.quantidadeParcelas}x de {formatMoeda(emprestimo.valorParcela)}
          </p>
        </div>
        <div className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm">
          <p className="text-xs text-gray-500">Taxa de juros</p>
          <p className="text-lg font-semibold">
            {Number(emprestimo.taxaJuros)}% ({emprestimo.tipoJuros.toLowerCase()})
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-gray-700">Cronograma de parcelas</h2>
        </div>
        <table className="w-full text-sm">
          <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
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
          <tbody className="divide-y divide-gray-100">
            {emprestimo.parcelas?.map((parcela) => (
              <tr key={parcela.id} className="hover:bg-gray-50">
                <td className="px-4 py-2">{parcela.numero}</td>
                <td className="px-4 py-2 text-gray-600">
                  {formatData(parcela.dataVencimento)} às {parcela.horaLimite}
                </td>
                <td className="px-4 py-2 text-gray-600">{formatMoeda(parcela.valorPrevisto)}</td>
                <td className="px-4 py-2 text-gray-600">
                  {Number(parcela.jurosAtraso) > 0 ? formatMoeda(parcela.jurosAtraso) : '-'}
                </td>
                <td className="px-4 py-2 text-gray-600">{formatMoeda(parcela.valorPago)}</td>
                <td className="px-4 py-2">
                  <StatusBadge status={parcela.status} label={statusParcelaLabel[parcela.status]} />
                </td>
                <td className="px-4 py-2 text-right">
                  {parcela.status !== 'PAGO' && parcela.status !== 'CANCELADO' && (
                    <button
                      onClick={() => setParcelaSelecionada(parcela)}
                      className="text-xs font-medium text-brand-600 hover:underline"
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

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-100 px-5 py-3">
          <h2 className="text-sm font-semibold text-gray-700">Histórico de pagamentos</h2>
        </div>
        {emprestimo.pagamentos && emprestimo.pagamentos.length > 0 ? (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-left text-xs uppercase text-gray-500">
              <tr>
                <th className="px-4 py-2">Data</th>
                <th className="px-4 py-2">Valor</th>
                <th className="px-4 py-2">Forma</th>
                <th className="px-4 py-2">Registrado por</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {emprestimo.pagamentos.map((p) => (
                <tr key={p.id}>
                  <td className="px-4 py-2 text-gray-600">{formatData(p.dataPagamento)}</td>
                  <td className="px-4 py-2 text-gray-600">{formatMoeda(p.valorPago)}</td>
                  <td className="px-4 py-2 text-gray-600">{formaPagamentoLabel[p.formaPagamento]}</td>
                  <td className="px-4 py-2 text-gray-600">{p.registradoPor?.nome || '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="px-5 py-4 text-sm text-gray-400">Nenhum pagamento registrado ainda.</p>
        )}
      </div>

      {emprestimo.documentos && emprestimo.documentos.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
          <div className="border-b border-gray-100 px-5 py-3">
            <h2 className="text-sm font-semibold text-gray-700">Comprovantes anexados</h2>
          </div>
          <ul className="divide-y divide-gray-100">
            {emprestimo.documentos.map((doc) => (
              <li key={doc.id} className="flex items-center justify-between px-5 py-3 text-sm">
                <div>
                  <p className="font-medium text-gray-800">{tipoDocumentoLabel[doc.tipo] ?? doc.tipo}</p>
                  <p className="text-xs text-gray-500">
                    {doc.nomeOriginal} · {formatDataHora(doc.createdAt)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleDownloadComprovante(doc.id, doc.nomeOriginal)}
                  className="flex flex-shrink-0 items-center gap-1 text-xs font-medium text-brand-600 hover:underline"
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
