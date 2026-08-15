import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { api, ApiError } from '../lib/api';
import { PageHeader } from '../components/PageHeader';
import { ClienteSearchSelect } from '../components/ClienteSearchSelect';
import { formatMoeda, tipoContratoLabel, tipoJurosLabel } from '../lib/format';
import type { Cliente, Emprestimo, FormaPagamento, PacoteEmprestimo } from '../types';

const hoje = new Date().toISOString().slice(0, 10);

const campo =
  'w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-brand-500 focus:outline-none';
const rotulo = 'mb-1 block text-sm font-medium text-gray-700';

export default function EmprestimoForm() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const clienteIdInicial = searchParams.get('clienteId') || '';

  const [clienteInicial, setClienteInicial] = useState<Cliente | null>(null);
  const [clienteId, setClienteId] = useState(clienteIdInicial);
  const [pacotes, setPacotes] = useState<PacoteEmprestimo[]>([]);
  const [pacoteId, setPacoteId] = useState('');
  const [dataContratacao, setDataContratacao] = useState(hoje);
  const [primeiroVencimento, setPrimeiroVencimento] = useState('');
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('PIX');
  const [observacoes, setObservacoes] = useState('');
  const [jaRecebeu, setJaRecebeu] = useState(false);
  const [carregandoPacotes, setCarregandoPacotes] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const inputArquivoRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api
      .get<PacoteEmprestimo[]>('/pacotes?ativos=true')
      .then(setPacotes)
      .catch(() => setErro('Não foi possível carregar os pacotes de empréstimo.'))
      .finally(() => setCarregandoPacotes(false));
  }, []);

  useEffect(() => {
    if (!clienteIdInicial) return;
    api
      .get<Cliente>(`/clientes/${clienteIdInicial}`)
      .then(setClienteInicial)
      .catch(() => {
        // se falhar, o campo de busca simplesmente fica vazio pro usuário buscar de novo
      });
  }, [clienteIdInicial]);

  const pacoteSelecionado = pacotes.find((p) => p.id === pacoteId) ?? null;

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErro(null);

    if (jaRecebeu && !inputArquivoRef.current?.files?.[0]) {
      setErro('Anexe o comprovante de pagamento enviado ao cliente.');
      return;
    }

    setSalvando(true);
    try {
      const emprestimo = await api.post<Emprestimo>('/emprestimos', {
        clienteId,
        pacoteId,
        dataContratacao,
        primeiroVencimento,
        formaPagamento,
        observacoes: observacoes || undefined,
      });

      if (jaRecebeu) {
        const arquivo = inputArquivoRef.current?.files?.[0];
        if (arquivo) {
          try {
            const formData = new FormData();
            formData.append('arquivo', arquivo);
            await api.upload(`/emprestimos/${emprestimo.id}/comprovante`, formData);
          } catch (err) {
            // O empréstimo já foi criado — não deixa o usuário travado numa
            // tela quebrada, só avisa e manda pra página do empréstimo, onde
            // dá pra tentar anexar de novo.
            navigate(`/emprestimos/${emprestimo.id}`);
            alert(
              `Empréstimo criado, mas não foi possível enviar o comprovante automaticamente: ${
                err instanceof ApiError ? err.message : 'erro desconhecido'
              }. Anexe o comprovante na página do empréstimo para ativá-lo.`,
            );
            return;
          }
        }
      }

      navigate(`/emprestimos/${emprestimo.id}`);
    } catch (err) {
      setErro(err instanceof ApiError ? err.message : 'Não foi possível criar o empréstimo.');
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <Link to="/emprestimos" className="text-sm text-brand-600 hover:underline">
          ← Voltar para empréstimos
        </Link>
        <PageHeader
          title="Novo empréstimo"
          subtitle="Escolha o cliente e o pacote — os valores e prazos seguem o pacote escolhido."
        />
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid gap-4 rounded-xl border border-gray-200 bg-white p-6 shadow-sm md:grid-cols-2">
          <div className="md:col-span-2">
            <label className={rotulo}>Cliente</label>
            <ClienteSearchSelect
              value={clienteId}
              onChange={(id) => setClienteId(id)}
              clienteInicial={clienteInicial}
            />
          </div>

          <div className="md:col-span-2">
            <label className={rotulo}>Pacote</label>
            <select
              required
              value={pacoteId}
              onChange={(e) => setPacoteId(e.target.value)}
              disabled={carregandoPacotes}
              className={campo}
            >
              <option value="">{carregandoPacotes ? 'Carregando pacotes...' : 'Selecione um pacote...'}</option>
              {pacotes.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nome} — R$ {Number(p.valorPrincipal).toLocaleString('pt-BR')} em {p.quantidadeParcelas}x
                </option>
              ))}
            </select>
            {!carregandoPacotes && pacotes.length === 0 && (
              <p className="mt-1.5 text-xs text-amber-700">
                Nenhum pacote ativo cadastrado ainda.{' '}
                <Link to="/pacotes" className="underline">
                  Cadastre um pacote
                </Link>{' '}
                antes de criar um empréstimo.
              </p>
            )}

            {pacoteSelecionado && (
              <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-lg border border-gray-100 bg-gray-50 p-3 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-xs text-gray-500">Valor</p>
                  <p className="font-medium text-gray-800">{formatMoeda(pacoteSelecionado.valorPrincipal)}</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Parcelas</p>
                  <p className="font-medium text-gray-800">{pacoteSelecionado.quantidadeParcelas}x</p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Juros</p>
                  <p className="font-medium text-gray-800">
                    {Number(pacoteSelecionado.taxaJuros)}% ({tipoJurosLabel[pacoteSelecionado.tipoJuros]})
                  </p>
                </div>
                <div>
                  <p className="text-xs text-gray-500">Tipo de contrato</p>
                  <p className="font-medium text-gray-800">{tipoContratoLabel[pacoteSelecionado.tipoContrato]}</p>
                </div>
              </div>
            )}
          </div>

          <div>
            <label className={rotulo}>Data da contratação</label>
            <input
              required
              type="date"
              value={dataContratacao}
              onChange={(e) => setDataContratacao(e.target.value)}
              className={campo}
            />
          </div>
          <div>
            <label className={rotulo}>Primeiro vencimento</label>
            <input
              required
              type="date"
              value={primeiroVencimento}
              onChange={(e) => setPrimeiroVencimento(e.target.value)}
              className={campo}
            />
          </div>

          <div>
            <label className={rotulo}>Forma de pagamento</label>
            <select
              value={formaPagamento}
              onChange={(e) => setFormaPagamento(e.target.value as FormaPagamento)}
              className={campo}
            >
              <option value="PIX">Pix</option>
              <option value="DINHEIRO">Dinheiro</option>
              <option value="TRANSFERENCIA">Transferência</option>
              <option value="BOLETO">Boleto</option>
              <option value="CARTAO">Cartão</option>
              <option value="OUTRO">Outro</option>
            </select>
          </div>
          <div />

          <div className="md:col-span-2">
            <label className={rotulo}>Observações</label>
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              rows={3}
              className={campo}
            />
          </div>
        </div>

        <div className="rounded-xl border border-gray-200 bg-white p-6 shadow-sm">
          <label className={rotulo}>O cliente já recebeu o valor?</label>
          <div className="flex flex-col gap-2 sm:flex-row sm:gap-4">
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="radio" checked={!jaRecebeu} onChange={() => setJaRecebeu(false)} />
              Ainda não — fica pendente de liberação
            </label>
            <label className="flex items-center gap-2 text-sm text-gray-700">
              <input type="radio" checked={jaRecebeu} onChange={() => setJaRecebeu(true)} />
              Sim, já enviei o valor
            </label>
          </div>

          {jaRecebeu ? (
            <div className="mt-3">
              <label className={rotulo}>Comprovante de pagamento (print ou PDF)</label>
              <input
                ref={inputArquivoRef}
                type="file"
                accept=".pdf,.jpg,.jpeg,.png,.webp"
                className="block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-600 file:px-3 file:py-2 file:text-sm file:font-medium file:text-white hover:file:bg-brand-700"
              />
              <p className="mt-1.5 text-xs text-gray-500">
                O empréstimo já é criado como ativo, com o comprovante anexado.
              </p>
            </div>
          ) : (
            <p className="mt-3 text-xs text-gray-500">
              O empréstimo entra na fila de <Link to="/liberacao" className="text-brand-600 hover:underline">Liberação</Link> — fica pendente até
              alguém anexar o comprovante de pagamento.
            </p>
          )}
        </div>

        {erro && <p className="text-sm text-red-600">{erro}</p>}

        <div>
          <button
            type="submit"
            disabled={salvando || !clienteId || !pacoteId}
            className="rounded-lg bg-brand-600 px-4 py-2 text-sm font-medium text-white hover:bg-brand-700 disabled:opacity-60"
          >
            {salvando ? 'Criando...' : 'Criar empréstimo'}
          </button>
        </div>
      </form>
    </div>
  );
}
