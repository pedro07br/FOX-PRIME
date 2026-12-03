import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { IconPlus, IconTrash, IconX } from '../components/icons';
import { formatMoeda, formatTaxaJuros, multiplicadorJurosTotal, tipoContratoLabel, tipoMultaHoraLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import type { PacoteEmprestimo, TipoContrato, TipoJuros, TipoMultaHora } from '../types';

const PACOTE_VAZIO = {
  nome: '',
  descricao: '',
  valorPrincipal: '',
  taxaJuros: '',
  tipoJuros: 'SIMPLES' as TipoJuros,
  quantidadeParcelas: '10',
  tipoContrato: 'DIARIO' as TipoContrato,
  horaLimitePagamento: '18:00',
  multaAtrasoPercentual: '2',
  jurosAtrasoDiaPercentual: '0.033',
  multaHoraAtrasoTipo: 'FIXO' as TipoMultaHora,
  multaHoraAtrasoValor: '0',
  multaHoraAtrasoLimiteVezes: '0',
  ativo: true,
};

/**
 * Espelha calcularValorTotalEmprestimo do backend
 * (backend/src/services/calculo.service.ts) — só pra dar o preview ao vivo
 * no formulário, antes de salvar. O valor que vale de verdade é sempre o
 * que o backend recalcula e retorna (valorTotalEstimado no pacote salvo);
 * se um dia a fórmula lá mudar, teria que espelhar aqui também.
 */
function calcularPreview(dados: {
  valorPrincipal: number;
  taxaJuros: number;
  tipoJuros: TipoJuros;
  quantidadeParcelas: number;
}): { valorJuros: number; valorTotal: number; valorParcela: number; valorUltimaParcela: number } | null {
  const { valorPrincipal, taxaJuros, tipoJuros, quantidadeParcelas } = dados;
  if (!(valorPrincipal > 0) || !(quantidadeParcelas > 0) || Number.isNaN(taxaJuros)) return null;

  const valorTotal =
    tipoJuros === 'TOTAL'
      ? valorPrincipal * (1 + taxaJuros / 100)
      : tipoJuros === 'COMPOSTO'
        ? valorPrincipal * Math.pow(1 + taxaJuros / 100, quantidadeParcelas)
        : valorPrincipal * (1 + (taxaJuros / 100) * quantidadeParcelas);

  const round2 = (v: number) => Math.round((v + Number.EPSILON) * 100) / 100;
  const total = round2(valorTotal);
  const valorParcela = round2(total / quantidadeParcelas);
  // Igual a gerarCronogramaParcelas: a última parcela absorve o arredondamento
  // pra soma bater com o total (ex.: 1.300 em 24x = 23 x 54,17 + 54,09).
  const valorUltimaParcela = round2(total - valorParcela * (quantidadeParcelas - 1));
  return { valorTotal: total, valorJuros: round2(total - valorPrincipal), valorParcela, valorUltimaParcela };
}

function ModalPacote({
  pacote,
  onFechar,
  onSalvo,
}: {
  pacote: PacoteEmprestimo | null;
  onFechar: () => void;
  onSalvo: () => void;
}) {
  const [form, setForm] = useState(
    pacote
      ? {
          nome: pacote.nome,
          descricao: pacote.descricao ?? '',
          valorPrincipal: String(pacote.valorPrincipal),
          taxaJuros: String(pacote.taxaJuros),
          tipoJuros: pacote.tipoJuros,
          quantidadeParcelas: String(pacote.quantidadeParcelas),
          tipoContrato: pacote.tipoContrato,
          horaLimitePagamento: pacote.horaLimitePagamento,
          multaAtrasoPercentual: String(pacote.multaAtrasoPercentual),
          jurosAtrasoDiaPercentual: String(pacote.jurosAtrasoDiaPercentual),
          multaHoraAtrasoTipo: pacote.multaHoraAtrasoTipo,
          multaHoraAtrasoValor: String(pacote.multaHoraAtrasoValor),
          multaHoraAtrasoLimiteVezes: String(pacote.multaHoraAtrasoLimiteVezes),
          ativo: pacote.ativo,
        }
      : PACOTE_VAZIO,
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  // No juros TOTAL, dá pra digitar a taxa (100%) ou o multiplicador (2x);
  // um atualiza o outro. A taxa é o que vai pro backend.
  const [multiplicador, setMultiplicador] = useState(() =>
    form.taxaJuros === '' ? '' : String(multiplicadorJurosTotal(form.taxaJuros)),
  );

  function alterarTaxa(valor: string) {
    set('taxaJuros', valor);
    setMultiplicador(valor === '' ? '' : String(Math.round(multiplicadorJurosTotal(valor) * 10000) / 10000));
  }

  function alterarMultiplicador(valor: string) {
    setMultiplicador(valor);
    set('taxaJuros', valor === '' ? '' : String(Math.round((Number(valor) - 1) * 100 * 10000) / 10000));
  }

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

  const preview = useMemo(
    () =>
      calcularPreview({
        valorPrincipal: Number(form.valorPrincipal),
        taxaJuros: Number(form.taxaJuros),
        tipoJuros: form.tipoJuros,
        quantidadeParcelas: Number(form.quantidadeParcelas),
      }),
    [form.valorPrincipal, form.taxaJuros, form.tipoJuros, form.quantidadeParcelas],
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);
    setSalvando(true);
    try {
      const payload = {
        ...form,
        valorPrincipal: Number(form.valorPrincipal),
        taxaJuros: Number(form.taxaJuros),
        quantidadeParcelas: Number(form.quantidadeParcelas),
        multaAtrasoPercentual: Number(form.multaAtrasoPercentual),
        jurosAtrasoDiaPercentual: Number(form.jurosAtrasoDiaPercentual),
        multaHoraAtrasoValor: Number(form.multaHoraAtrasoValor),
        multaHoraAtrasoLimiteVezes: Number(form.multaHoraAtrasoLimiteVezes),
      };
      if (pacote) {
        await api.put(`/pacotes/${pacote.id}`, payload);
      } else {
        await api.post('/pacotes', payload);
      }
      onSalvo();
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível salvar o pacote.');
    } finally {
      setSalvando(false);
    }
  }

  const campo =
    'w-full rounded-lg border border-gray-300 dark:border-gray-700 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700 dark:text-gray-300';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-lg flex-col rounded-xl bg-white dark:bg-gray-900 shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 dark:border-gray-800 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900 dark:text-gray-100">{pacote ? 'Editar pacote' : 'Novo pacote'}</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800 hover:text-gray-600 dark:hover:text-gray-400">
            <IconX className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col overflow-hidden">
          <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
            <div>
              <label className={rotulo}>Nome do pacote</label>
              <input
                required
                value={form.nome}
                onChange={(e) => set('nome', e.target.value)}
                className={campo}
                placeholder="Ex: Empréstimo R$500 — 10x diário"
              />
            </div>
            <div>
              <label className={rotulo}>Descrição (opcional)</label>
              <textarea value={form.descricao} onChange={(e) => set('descricao', e.target.value)} rows={2} className={campo} />
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={rotulo}>Valor principal (R$)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.valorPrincipal}
                  onChange={(e) => set('valorPrincipal', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Tipo de juros</label>
                <select value={form.tipoJuros} onChange={(e) => set('tipoJuros', e.target.value as TipoJuros)} className={campo}>
                  <option value="SIMPLES">Por parcela (simples)</option>
                  <option value="COMPOSTO">Por parcela (composto)</option>
                  <option value="TOTAL">Total sobre o valor</option>
                </select>
              </div>
              <div>
                <label className={rotulo}>
                  {form.tipoJuros === 'TOTAL' ? 'Juros total (% sobre o valor)' : 'Taxa de juros (% por parcela)'}
                </label>
                <input
                  required
                  type="number"
                  step="0.0001"
                  min="0"
                  value={form.taxaJuros}
                  onChange={(e) => alterarTaxa(e.target.value)}
                  className={campo}
                />
              </div>
              {form.tipoJuros === 'TOTAL' && (
                <div>
                  <label className={rotulo}>ou multiplicador (2 = paga o dobro)</label>
                  <input
                    type="number"
                    step="0.0001"
                    min="1"
                    value={multiplicador}
                    onChange={(e) => alterarMultiplicador(e.target.value)}
                    className={campo}
                  />
                </div>
              )}
              <div>
                <label className={rotulo}>Tipo de contrato</label>
                <select
                  value={form.tipoContrato}
                  onChange={(e) => set('tipoContrato', e.target.value as TipoContrato)}
                  className={campo}
                >
                  <option value="DIARIO">Diário</option>
                  <option value="MENSAL">Mensal</option>
                </select>
              </div>
              <div>
                <label className={rotulo}>Quantidade de parcelas</label>
                <input
                  required
                  type="number"
                  min="1"
                  value={form.quantidadeParcelas}
                  onChange={(e) => set('quantidadeParcelas', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Horário limite de pagamento (cada parcela)</label>
                <input
                  required
                  type="time"
                  value={form.horaLimitePagamento}
                  onChange={(e) => set('horaLimitePagamento', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Multa de atraso (%, uma vez a partir do 1º dia)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={form.multaAtrasoPercentual}
                  onChange={(e) => set('multaAtrasoPercentual', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Juros de mora (% ao dia, a partir do 1º dia)</label>
                <input
                  type="number"
                  step="0.0001"
                  min="0"
                  value={form.jurosAtrasoDiaPercentual}
                  onChange={(e) => set('jurosAtrasoDiaPercentual', e.target.value)}
                  className={campo}
                />
              </div>
            </div>

            {preview && (
              <div className="rounded-lg border border-brand-100 bg-brand-50 dark:bg-brand-600/10 p-3">
                <p className="text-xs font-medium text-brand-800">Valor total que o cliente pagaria ao final</p>
                <div className="mt-1.5 grid grid-cols-3 gap-2 text-sm">
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Juros</p>
                    <p className="font-semibold text-gray-800 dark:text-gray-200">{formatMoeda(preview.valorJuros)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Total</p>
                    <p className="font-semibold text-brand-700 dark:text-brand-200">{formatMoeda(preview.valorTotal)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-gray-500 dark:text-gray-400">Cada parcela</p>
                    <p className="font-semibold text-gray-800 dark:text-gray-200">{formatMoeda(preview.valorParcela)}</p>
                    {preview.valorUltimaParcela !== preview.valorParcela && (
                      <p className="text-xs text-gray-500 dark:text-gray-400">
                        última: {formatMoeda(preview.valorUltimaParcela)}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            )}

            <div className="border-t border-gray-100 dark:border-gray-800 pt-4">
              <p className="text-sm font-medium text-gray-800 dark:text-gray-200">Multa por hora (mesmo dia do vencimento)</p>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                A partir do horário-limite, soma o valor abaixo a cada hora completa até meia-noite (no máximo pelo
                número de vezes definido) — depois de meia-noite, passa a valer a multa/juros de mora por dia acima,
                somados ao que já tiver acumulado aqui. Deixe "Quantidade máxima de vezes" em 0 para desativar.
              </p>
              <div className="mt-2 grid grid-cols-2 gap-4 sm:grid-cols-3">
                <div>
                  <label className={rotulo}>Tipo</label>
                  <select
                    value={form.multaHoraAtrasoTipo}
                    onChange={(e) => set('multaHoraAtrasoTipo', e.target.value as TipoMultaHora)}
                    className={campo}
                  >
                    <option value="FIXO">{tipoMultaHoraLabel.FIXO}</option>
                    <option value="PERCENTUAL">{tipoMultaHoraLabel.PERCENTUAL}</option>
                  </select>
                </div>
                <div>
                  <label className={rotulo}>{form.multaHoraAtrasoTipo === 'FIXO' ? 'Valor (R$/hora)' : 'Valor (%/hora)'}</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={form.multaHoraAtrasoValor}
                    onChange={(e) => set('multaHoraAtrasoValor', e.target.value)}
                    className={campo}
                  />
                </div>
                <div>
                  <label className={rotulo}>Quantidade máxima de vezes</label>
                  <input
                    type="number"
                    step="1"
                    min="0"
                    max="24"
                    value={form.multaHoraAtrasoLimiteVezes}
                    onChange={(e) => set('multaHoraAtrasoLimiteVezes', e.target.value)}
                    className={campo}
                  />
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-gray-700 dark:text-gray-300">
              <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} />
              Pacote ativo (disponível para uso no cadastro de empréstimos)
            </label>
          </div>

          <div className="border-t border-gray-100 dark:border-gray-800 px-6 py-4">
            {erro && <p className="mb-2 text-sm text-red-600 dark:text-red-400">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onFechar} className="rounded-lg border border-gray-300 dark:border-gray-700 px-4 py-2 text-sm text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-800">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={salvando}
                className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
              >
                {salvando ? 'Salvando...' : 'Salvar pacote'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function Pacotes() {
  const { usuario } = useAuth();
  const isAdmin = usuario?.role === 'ADMIN';
  const [pacotes, setPacotes] = useState<PacoteEmprestimo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [modalAberto, setModalAberto] = useState(false);
  const [pacoteEditando, setPacoteEditando] = useState<PacoteEmprestimo | null>(null);

  async function carregar() {
    setCarregando(true);
    setErro(null);
    try {
      const dados = await api.get<PacoteEmprestimo[]>('/pacotes');
      setPacotes(dados);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível carregar os pacotes.');
    } finally {
      setCarregando(false);
    }
  }

  useEffect(() => {
    carregar();
  }, []);

  async function handleRemover(pacote: PacoteEmprestimo) {
    if (!confirm(`Remover o pacote "${pacote.nome}"? Se ele já tiver sido usado em algum empréstimo, será apenas desativado.`)) return;
    try {
      await api.delete(`/pacotes/${pacote.id}`);
      carregar();
    } catch (err) {
      alert(err instanceof ApiError ? err.message : 'Não foi possível remover o pacote.');
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Pacotes de empréstimo"
        subtitle="Modelos pré-definidos seguindo a política da empresa, usados para agilizar o cadastro"
        actions={
          isAdmin && (
            <button
              onClick={() => {
                setPacoteEditando(null);
                setModalAberto(true);
              }}
              className="flex items-center gap-1.5 rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700"
            >
              <IconPlus className="h-4 w-4" />
              Novo pacote
            </button>
          )
        }
      />

      <div className="overflow-hidden rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 dark:border-gray-800 bg-gray-50 dark:bg-gray-800 text-left text-xs font-semibold uppercase tracking-wide text-gray-500 dark:text-gray-400">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Valor principal</th>
              <th className="px-4 py-3">Taxa de juros</th>
              <th className="px-4 py-3">Parcelas</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Total a pagar</th>
              <th className="px-4 py-3">Status</th>
              {isAdmin && <th className="px-4 py-3"></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
            {carregando ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-red-600 dark:text-red-400">{erro}</td>
              </tr>
            ) : pacotes.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400 dark:text-gray-500">Nenhum pacote cadastrado.</td>
              </tr>
            ) : (
              pacotes.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50 dark:hover:bg-gray-800">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900 dark:text-gray-100">{p.nome}</p>
                    {p.descricao && <p className="text-xs text-gray-500 dark:text-gray-400">{p.descricao}</p>}
                  </td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatMoeda(p.valorPrincipal)}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{formatTaxaJuros(p.taxaJuros, p.tipoJuros)}</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{p.quantidadeParcelas}x</td>
                  <td className="px-4 py-3 text-gray-600 dark:text-gray-400">{tipoContratoLabel[p.tipoContrato] ?? p.tipoContrato}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-800 dark:text-gray-200">{formatMoeda(p.valorTotalEstimado)}</p>
                    {p.valorJurosEstimado !== undefined && (
                      <p className="text-xs text-gray-500 dark:text-gray-400">+{formatMoeda(p.valorJurosEstimado)} de juros</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${p.ativo ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-300' : 'bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400'}`}>
                      {p.ativo ? 'Ativo' : 'Inativo'}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="px-4 py-3 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => {
                            setPacoteEditando(p);
                            setModalAberto(true);
                          }}
                          className="text-xs font-medium text-brand-600 dark:text-brand-200 hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleRemover(p)}
                          title="Remover"
                          className="rounded-md p-1 text-gray-400 dark:text-gray-500 hover:bg-red-50 dark:hover:bg-red-900/20 hover:text-red-600 dark:hover:text-red-400"
                        >
                          <IconTrash className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalAberto && (
        <ModalPacote
          pacote={pacoteEditando}
          onFechar={() => setModalAberto(false)}
          onSalvo={() => {
            setModalAberto(false);
            carregar();
          }}
        />
      )}
    </div>
  );
}
