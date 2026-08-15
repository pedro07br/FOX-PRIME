import { useEffect, useState, type FormEvent } from 'react';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { IconPlus, IconTrash, IconX } from '../components/icons';
import { formatMoeda, tipoContratoLabel } from '../lib/format';
import { useAuth } from '../context/AuthContext';
import type { PacoteEmprestimo, TipoContrato, TipoJuros } from '../types';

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
  ativo: true,
};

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
          ativo: pacote.ativo,
        }
      : PACOTE_VAZIO,
  );
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function set<K extends keyof typeof form>(campo: K, valor: (typeof form)[K]) {
    setForm((f) => ({ ...f, [campo]: valor }));
  }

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
    'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
  const rotulo = 'mb-1 block text-sm font-medium text-gray-700';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 px-4 py-8">
      <div className="flex max-h-full w-full max-w-lg flex-col rounded-xl bg-white shadow-lg">
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">{pacote ? 'Editar pacote' : 'Novo pacote'}</h2>
          <button type="button" onClick={onFechar} className="rounded-md p-1 text-gray-400 hover:bg-gray-100 hover:text-gray-600">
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
                <label className={rotulo}>Taxa de juros (% por parcela)</label>
                <input
                  required
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.taxaJuros}
                  onChange={(e) => set('taxaJuros', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Tipo de juros</label>
                <select value={form.tipoJuros} onChange={(e) => set('tipoJuros', e.target.value as TipoJuros)} className={campo}>
                  <option value="SIMPLES">Simples</option>
                  <option value="COMPOSTO">Composto</option>
                </select>
              </div>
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
                <label className={rotulo}>Multa de atraso (%, uma vez)</label>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.multaAtrasoPercentual}
                  onChange={(e) => set('multaAtrasoPercentual', e.target.value)}
                  className={campo}
                />
              </div>
              <div>
                <label className={rotulo}>Juros de mora (% ao dia)</label>
                <input
                  type="number"
                  step="0.001"
                  min="0"
                  value={form.jurosAtrasoDiaPercentual}
                  onChange={(e) => set('jurosAtrasoDiaPercentual', e.target.value)}
                  className={campo}
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="checkbox" checked={form.ativo} onChange={(e) => set('ativo', e.target.checked)} />
              Pacote ativo (disponível para uso no cadastro de empréstimos)
            </label>
          </div>

          <div className="border-t border-gray-100 px-6 py-4">
            {erro && <p className="mb-2 text-sm text-red-600">{erro}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={onFechar} className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">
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

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <table className="w-full text-sm">
          <thead className="border-b border-gray-200 bg-gray-50 text-left text-xs font-semibold uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Nome</th>
              <th className="px-4 py-3">Valor principal</th>
              <th className="px-4 py-3">Taxa de juros</th>
              <th className="px-4 py-3">Parcelas</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Status</th>
              {isAdmin && <th className="px-4 py-3"></th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {carregando ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400">Carregando...</td>
              </tr>
            ) : erro ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-red-600">{erro}</td>
              </tr>
            ) : pacotes.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400">Nenhum pacote cadastrado.</td>
              </tr>
            ) : (
              pacotes.map((p) => (
                <tr key={p.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-gray-900">{p.nome}</p>
                    {p.descricao && <p className="text-xs text-gray-500">{p.descricao}</p>}
                  </td>
                  <td className="px-4 py-3 text-gray-600">{formatMoeda(p.valorPrincipal)}</td>
                  <td className="px-4 py-3 text-gray-600">{Number(p.taxaJuros)}%</td>
                  <td className="px-4 py-3 text-gray-600">{p.quantidadeParcelas}x</td>
                  <td className="px-4 py-3 text-gray-600">{tipoContratoLabel[p.tipoContrato] ?? p.tipoContrato}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${p.ativo ? 'bg-emerald-100 text-emerald-800' : 'bg-gray-100 text-gray-600'}`}>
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
                          className="text-xs font-medium text-brand-600 hover:underline"
                        >
                          Editar
                        </button>
                        <button
                          onClick={() => handleRemover(p)}
                          title="Remover"
                          className="rounded-md p-1 text-gray-400 hover:bg-red-50 hover:text-red-600"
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
