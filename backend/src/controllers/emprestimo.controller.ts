import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import {
  calcularEncargosParcela,
  calcularValorTotalEmprestimo,
  gerarCronogramaParcelas,
  intervaloVencimentoHoje,
  VALOR_TOTAL_MAXIMO,
} from '../services/calculo.service';
import { descriptografarCliente, hashParaBuscaDigitos } from '../services/clienteCripto.service';
import { recalcularClassificacaoCliente } from '../services/classificacaoCliente.service';
import { apenasDigitos } from '../utils/crypto';
import { dentroDaCarteira, escopoCarteiraCliente } from '../utils/escopoCarteira';

/**
 * Todo empréstimo segue um pacote — é o pacote que define valor, juros,
 * quantidade de parcelas, tipo de contrato e horário-limite (ver
 * criarEmprestimo abaixo, que busca esses valores no servidor a partir do
 * pacoteId; nada disso é aceito vindo do corpo da requisição). O que resta
 * ser preenchido por empréstimo é só o que realmente varia de caso a caso:
 * quem é o cliente, quando foi contratado, quando vence a primeira parcela,
 * como o dinheiro foi/será enviado, e observações.
 */
const emprestimoSchema = z
  .object({
    clienteId: z.string().min(1, 'Selecione um cliente.'),
    pacoteId: z.string().min(1, 'Selecione um pacote.'),
    dataContratacao: z.coerce.date(),
    primeiroVencimento: z.coerce.date(),
    formaPagamento: z
      .enum(['DINHEIRO', 'PIX', 'TRANSFERENCIA', 'BOLETO', 'CARTAO', 'OUTRO'])
      .default('PIX'),
    observacoes: z.string().optional(),
    // Preenchido quando este empréstimo novo é a renovação de um contrato
    // já quitado do mesmo cliente (ver criarEmprestimo, que valida isso).
    renovadoDeId: z.string().optional(),
  })
  .refine((dados) => dados.primeiroVencimento > dados.dataContratacao, {
    // Regra de negócio: quem recebe o empréstimo só começa a pagar no dia
    // seguinte — nunca no mesmo dia da contratação. Além de fazer sentido
    // pro cliente (o dinheiro acabou de sair), evita que o job de vencimento
    // já trate a primeira parcela como "vence hoje"/atrasada no próprio dia
    // em que o contrato foi cadastrado.
    message: 'O primeiro vencimento deve ser pelo menos um dia depois da contratação — o cliente começa a pagar no dia seguinte ao recebimento do valor.',
    path: ['primeiroVencimento'],
  });

export async function listarEmprestimos(req: Request, res: Response) {
  const { status, clienteId, busca, renovacao } = req.query;

  const where: Record<string, unknown> = {};
  if (status) where.status = status;
  if (clienteId) where.clienteId = clienteId;
  // ?renovacao=true: só empréstimos que são renovação de um contrato
  // anterior (renovadoDeId preenchido) — filtro dedicado pedido pra
  // acompanhar separadamente quem já renovou.
  if (renovacao === 'true') where.renovadoDeId = { not: null };
  if (busca) {
    const condicoes: Record<string, unknown>[] = [{ cliente: { nomeCompleto: { contains: String(busca) } } }];

    // CPF é cifrado: só dá pra buscar por valor EXATO (via hash), não por trecho.
    const digitos = apenasDigitos(String(busca));
    if (digitos.length >= 8) {
      condicoes.push({ cliente: { cpfHash: hashParaBuscaDigitos(digitos) } });
    }

    where.OR = condicoes;
  }

  // Operador só vê empréstimos de clientes da própria carteira; admin vê
  // tudo (ou filtra por ?carteiraId=). Ver escopoCarteira.ts.
  const escopo = escopoCarteiraCliente(req);
  if (Object.keys(escopo).length > 0) {
    where.cliente = escopo;
  }

  const emprestimos = await prisma.emprestimo.findMany({
    where,
    include: {
      cliente: { select: { id: true, nomeCompleto: true, cpf: true } },
      pacote: { select: { id: true, nome: true } },
      renovadoDe: { select: { id: true, numero: true } },
      criadoPor: { select: { id: true, nome: true } },
    },
    orderBy: { createdAt: 'desc' },
  });

  const emprestimosDecifrados = emprestimos.map((emp) => ({
    ...emp,
    cliente: { ...emp.cliente, cpf: descriptografarCliente(emp.cliente).cpf },
  }));

  res.json(emprestimosDecifrados);
}

export async function obterEmprestimo(req: Request, res: Response) {
  const emprestimo = await prisma.emprestimo.findUnique({
    where: { id: req.params.id },
    include: {
      cliente: true,
      pacote: true,
      parcelas: { orderBy: { numero: 'asc' } },
      // registradoPor e documentos: a tela de detalhe do empréstimo mostra
      // quem registrou cada pagamento e o comprovante anexado (se houver) —
      // sem esse include, "registradoPor" sempre chegava undefined lá.
      pagamentos: {
        orderBy: { dataPagamento: 'desc' },
        include: { registradoPor: { select: { id: true, nome: true } }, documentos: true },
      },
      // enviadoPor: no comprovante de liberação, é quem liberou o empréstimo.
      documentos: {
        orderBy: { createdAt: 'desc' },
        include: { enviadoPor: { select: { id: true, nome: true } } },
      },
      // Quem cadastrou o contrato ("Cadastrado por" na tela).
      criadoPor: { select: { id: true, nome: true } },
      // Cadeia de renovação: de qual contrato este veio (se for renovação) e
      // pra qual contrato ele foi renovado (se já tiver sido renovado).
      renovadoDe: { select: { id: true, numero: true, status: true } },
      renovacoes: { select: { id: true, numero: true, status: true } },
    },
  });

  if (!emprestimo) throw new NotFoundError('Empréstimo');
  if (!dentroDaCarteira(req, emprestimo.cliente.carteiraId)) throw new NotFoundError('Empréstimo');

  res.json({
    ...emprestimo,
    parcelas: parcelasComEncargosDoMomento(emprestimo),
    cliente: descriptografarCliente(emprestimo.cliente),
  });
}

/**
 * O job grava juros/multa a cada 15 min; entre uma rodada e outra (logo após
 * o horário-limite ou a meia-noite) a parcela ainda aparece com o valor
 * antigo, e a janela de pagamento sugeria esse saldo — o pagamento ficava
 * PARCIAL com centavos sobrando. Aqui só a RESPOSTA recebe os encargos do
 * momento (mesmo cálculo do registro de pagamento); nada é gravado, e nunca
 * mostra menos do que já está gravado.
 */
function parcelasComEncargosDoMomento<
  P extends {
    status: string;
    dataVencimento: Date;
    horaLimite: string;
    valorPrevisto: unknown;
    valorPago: unknown;
    valorAtualizado: unknown;
    jurosAtraso: unknown;
    horasAtraso: number;
    diasAtraso: number;
  },
>(emprestimo: {
  status: string;
  multaAtrasoPercentual: unknown;
  jurosAtrasoDiaPercentual: unknown;
  multaHoraAtrasoTipo: 'FIXO' | 'PERCENTUAL';
  multaHoraAtrasoValor: unknown;
  multaHoraAtrasoLimiteVezes: number;
  parcelas: P[];
}): P[] {
  if (!['ATIVO', 'ATRASADO'].includes(emprestimo.status)) return emprestimo.parcelas;

  const agora = new Date();
  return emprestimo.parcelas.map((p) => {
    if (!['PENDENTE', 'PARCIAL', 'ATRASADO'].includes(p.status)) return p;

    const encargos = calcularEncargosParcela({
      dataVencimento: p.dataVencimento,
      horaLimite: p.horaLimite,
      valorPrevisto: Number(p.valorPrevisto),
      valorPago: Number(p.valorPago),
      condicoes: {
        multaAtrasoPercentual: Number(emprestimo.multaAtrasoPercentual),
        jurosAtrasoDiaPercentual: Number(emprestimo.jurosAtrasoDiaPercentual),
        multaHoraAtrasoTipo: emprestimo.multaHoraAtrasoTipo,
        multaHoraAtrasoValor: Number(emprestimo.multaHoraAtrasoValor),
        multaHoraAtrasoLimiteVezes: emprestimo.multaHoraAtrasoLimiteVezes,
      },
      agora,
    });

    if (encargos.valorAtualizado <= Number(p.valorAtualizado)) return p;

    return {
      ...p,
      horasAtraso: encargos.horasAtraso,
      diasAtraso: encargos.diasAtraso,
      jurosAtraso: encargos.jurosAtraso,
      valorAtualizado: encargos.valorAtualizado,
      status: encargos.diasAtraso > 0 ? 'ATRASADO' : p.status,
    };
  });
}

export async function criarEmprestimo(req: Request, res: Response) {
  const dados = emprestimoSchema.parse(req.body);

  const cliente = await prisma.cliente.findUnique({ where: { id: dados.clienteId } });
  if (!cliente) throw new NotFoundError('Cliente');
  if (!dentroDaCarteira(req, cliente.carteiraId)) throw new NotFoundError('Cliente');

  // Regra de negócio: o cliente só pode ter UM empréstimo em andamento por
  // vez (pendente de liberação, ativo ou atrasado) — nunca dois contratos
  // simultâneos. Isso vale tanto pra um empréstimo novo "solto" quanto pra
  // uma renovação: o fato do contrato indicado em renovadoDeId estar QUITADO
  // não garante, sozinho, que não exista OUTRO contrato ainda em aberto.
  const emprestimoEmAndamento = await prisma.emprestimo.findFirst({
    where: { clienteId: dados.clienteId, status: { in: ['EM_ANALISE', 'ATIVO', 'ATRASADO'] } },
    select: { id: true, numero: true },
  });
  if (emprestimoEmAndamento) {
    throw new AppError(
      `Este cliente já possui o empréstimo #${emprestimoEmAndamento.numero} em andamento. Só é possível abrir um novo contrato depois que o atual for quitado ou cancelado.`,
      400,
    );
  }

  // Renovação: só aceita um empréstimo do MESMO cliente e já QUITADO como
  // origem — não faz sentido "renovar" um contrato cancelado, ainda em
  // andamento, ou de outro cliente. Como o cliente já passou pela checagem
  // de carteira acima, o empréstimo de origem (que pertence a esse mesmo
  // cliente) já está automaticamente dentro do escopo — sem checagem extra.
  let renovadoDeId: string | null = null;
  if (dados.renovadoDeId) {
    const emprestimoAnterior = await prisma.emprestimo.findUnique({ where: { id: dados.renovadoDeId } });
    if (!emprestimoAnterior) throw new NotFoundError('Empréstimo a renovar');
    if (emprestimoAnterior.clienteId !== dados.clienteId) {
      throw new AppError('O empréstimo selecionado para renovação não pertence a este cliente.', 400);
    }
    if (emprestimoAnterior.status !== 'QUITADO') {
      throw new AppError('Só é possível renovar um empréstimo que já foi quitado.', 400);
    }
    renovadoDeId = emprestimoAnterior.id;
  }

  const pacote = await prisma.pacoteEmprestimo.findUnique({ where: { id: dados.pacoteId } });
  if (!pacote) throw new NotFoundError('Pacote de empréstimo');
  if (!pacote.ativo) {
    throw new AppError('Este pacote está inativo e não pode ser usado em novos empréstimos.', 400);
  }

  const valorPrincipal = Number(pacote.valorPrincipal);
  const taxaJuros = Number(pacote.taxaJuros);

  const { valorTotal, valorParcela } = calcularValorTotalEmprestimo({
    valorLiberado: valorPrincipal,
    taxaJuros,
    tipoJuros: pacote.tipoJuros,
    quantidadeParcelas: pacote.quantidadeParcelas,
  });

  // Defesa em profundidade: o pacote já é validado nesse mesmo teto ao ser
  // criado/editado (ver pacote.controller.ts), mas confere de novo aqui —
  // cobre pacotes cadastrados antes dessa validação existir — pra nunca
  // deixar a gravação do empréstimo estourar a coluna do banco com um erro
  // cru em vez de uma mensagem clara.
  if (valorTotal > VALOR_TOTAL_MAXIMO) {
    throw new AppError(
      `O total desse empréstimo ficaria em ${valorTotal.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })}, alto demais para o sistema registrar. Revise o pacote "${pacote.nome}" (taxa de juros, tipo de juros ou quantidade de parcelas) antes de usá-lo.`,
      400,
    );
  }

  const cronograma = gerarCronogramaParcelas({
    quantidadeParcelas: pacote.quantidadeParcelas,
    valorParcela,
    valorTotal,
    primeiroVencimento: dados.primeiroVencimento,
    horaLimite: pacote.horaLimitePagamento,
    tipoContrato: pacote.tipoContrato,
  });

  const emprestimo = await prisma.$transaction(async (tx) => {
    const novoEmprestimo = await tx.emprestimo.create({
      data: {
        clienteId: dados.clienteId,
        pacoteId: pacote.id,
        valorSolicitado: valorPrincipal,
        valorLiberado: valorPrincipal,
        taxaJuros,
        tipoJuros: pacote.tipoJuros,
        tipoContrato: pacote.tipoContrato,
        quantidadeParcelas: pacote.quantidadeParcelas,
        valorParcela,
        valorTotal,
        dataContratacao: dados.dataContratacao,
        dataLiberacao: null,
        primeiroVencimento: dados.primeiroVencimento,
        horaLimitePagamento: pacote.horaLimitePagamento,
        multaAtrasoPercentual: pacote.multaAtrasoPercentual,
        jurosAtrasoDiaPercentual: pacote.jurosAtrasoDiaPercentual,
        multaHoraAtrasoTipo: pacote.multaHoraAtrasoTipo,
        multaHoraAtrasoValor: pacote.multaHoraAtrasoValor,
        multaHoraAtrasoLimiteVezes: pacote.multaHoraAtrasoLimiteVezes,
        formaPagamento: dados.formaPagamento,
        observacoes: dados.observacoes,
        criadoPorId: req.usuario?.sub,
        renovadoDeId,
        // Nasce pendente de liberação — só passa a ATIVO quando alguém
        // anexar o comprovante de pagamento (POST /emprestimos/:id/comprovante).
        status: 'EM_ANALISE',
      },
    });

    await tx.parcela.createMany({
      data: cronograma.map((p) => ({
        emprestimoId: novoEmprestimo.id,
        numero: p.numero,
        dataVencimento: p.dataVencimento,
        horaLimite: p.horaLimite,
        valorPrevisto: p.valorPrevisto,
        valorAtualizado: p.valorAtualizado,
      })),
    });

    return novoEmprestimo;
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_EMPRESTIMO',
    entidade: 'Emprestimo',
    entidadeId: emprestimo.id,
    detalhes: { pacoteId: pacote.id, valorTotal, valorParcela, quantidadeParcelas: pacote.quantidadeParcelas },
  });

  const emprestimoCompleto = await prisma.emprestimo.findUnique({
    where: { id: emprestimo.id },
    include: {
      parcelas: { orderBy: { numero: 'asc' } },
      cliente: true,
      pacote: true,
      renovadoDe: { select: { id: true, numero: true, status: true } },
    },
  });

  res.status(201).json(
    emprestimoCompleto && { ...emprestimoCompleto, cliente: descriptografarCliente(emprestimoCompleto.cliente) },
  );
}

/**
 * Anexa o comprovante de que o valor do empréstimo foi enviado ao cliente
 * (print ou PDF do Pix/transferência/etc) e, com isso, ativa o empréstimo —
 * é o único jeito de um empréstimo sair de "pendente de liberação" (
 * EM_ANALISE) para ATIVO. Pode ser chamado tanto logo após a criação
 * (quando o valor já foi enviado na hora) quanto bem depois, a partir da
 * tela de Liberação.
 */
// Multipart: chega como texto "AAAA-MM-DD" (ou vazio = hoje).
const dataLiberacaoSchema = z.preprocess(
  (v) => (v === '' || v === null ? undefined : v),
  z.coerce.date({ message: 'Data da liberação inválida.' }).optional(),
);

export async function anexarComprovanteLiberacao(req: Request, res: Response) {
  const emprestimo = await prisma.emprestimo.findUnique({
    where: { id: req.params.id },
    include: { cliente: { select: { carteiraId: true } } },
  });
  if (!emprestimo) throw new NotFoundError('Empréstimo');
  if (!dentroDaCarteira(req, emprestimo.cliente.carteiraId)) throw new NotFoundError('Empréstimo');

  if (!req.file) throw new AppError('Nenhum arquivo enviado.', 400);

  if (emprestimo.status === 'CANCELADO') {
    throw new AppError('Não é possível anexar comprovante a um empréstimo cancelado.', 400);
  }

  // Só mexe no status se ele ainda estiver pendente de liberação. Se o
  // empréstimo já está ATIVO, ATRASADO ou QUITADO, anexar um comprovante
  // (ex: uma segunda via) não deve "resetar" esse estado de volta pra
  // ATIVO — em especial não faria sentido apagar um ATRASADO sem que
  // nenhum pagamento de verdade tenha sido registrado.
  const vaiAtivar = emprestimo.status === 'EM_ANALISE';

  // Os vencimentos são calculados no cadastro do empréstimo. Se a liberação
  // (o dinheiro saindo de fato) demora e o 1º vencimento já chegou, o
  // contrato nasceria com parcela vencida e cobrando juros de um dinheiro que
  // o cliente acabou de receber. Nesse caso o cronograma inteiro é empurrado
  // pelos dias de atraso da liberação, mantendo a mesma distância entre
  // contratação e 1º vencimento (e pulando domingo no DIARIO). Se o 1º
  // vencimento ainda está no futuro, nada muda.
  //
  // A conta usa o DIA EM QUE O DINHEIRO SAIU (campo opcional dataLiberacao,
  // padrão = hoje). Sem isso, cadastrar um contrato antigo (que já estava
  // rodando antes de entrar no sistema) e anexar o comprovante hoje
  // empurrava todo o cronograma pra frente, como se tivesse sido liberado
  // agora.
  const { inicio: hojeNegocio } = intervaloVencimentoHoje();
  const dataLiberacaoInformada = dataLiberacaoSchema.parse(req.body?.dataLiberacao);
  if (dataLiberacaoInformada && dataLiberacaoInformada.getTime() > hojeNegocio.getTime()) {
    throw new AppError('A data da liberação não pode ser no futuro.', 400);
  }
  if (dataLiberacaoInformada && dataLiberacaoInformada.getTime() < emprestimo.dataContratacao.getTime()) {
    throw new AppError('A data da liberação não pode ser anterior à data de contratação.', 400);
  }
  const diaLiberacao = dataLiberacaoInformada ?? hojeNegocio;
  const diasAtrasoLiberacao = Math.round(
    (diaLiberacao.getTime() - emprestimo.dataContratacao.getTime()) / (24 * 60 * 60 * 1000),
  );
  const novoCronograma =
    vaiAtivar && diasAtrasoLiberacao > 0 && emprestimo.primeiroVencimento.getTime() <= diaLiberacao.getTime()
      ? gerarCronogramaParcelas({
          quantidadeParcelas: emprestimo.quantidadeParcelas,
          valorParcela: Number(emprestimo.valorParcela),
          valorTotal: Number(emprestimo.valorTotal),
          primeiroVencimento: new Date(
            emprestimo.primeiroVencimento.getTime() + diasAtrasoLiberacao * 24 * 60 * 60 * 1000,
          ),
          horaLimite: emprestimo.horaLimitePagamento,
          tipoContrato: emprestimo.tipoContrato,
        })
      : null;

  const documento = await prisma.$transaction(async (tx) => {
    const novoDocumento = await tx.documento.create({
      data: {
        clienteId: emprestimo.clienteId,
        emprestimoId: emprestimo.id,
        tipo: 'COMPROVANTE_LIBERACAO',
        nomeOriginal: req.file!.originalname,
        nomeArquivo: req.file!.filename,
        caminhoArquivo: req.file!.path,
        mimeType: req.file!.mimetype,
        tamanhoBytes: req.file!.size,
        enviadoPorId: req.usuario?.sub,
      },
    });

    if (vaiAtivar) {
      await tx.emprestimo.update({
        where: { id: emprestimo.id },
        data: {
          status: 'ATIVO',
          // Liberação retroativa grava o dia informado; senão, o momento atual.
          dataLiberacao: dataLiberacaoInformada ?? new Date(),
          ...(novoCronograma ? { primeiroVencimento: novoCronograma[0].dataVencimento } : {}),
        },
      });
    }

    if (novoCronograma) {
      for (const p of novoCronograma) {
        await tx.parcela.updateMany({
          where: { emprestimoId: emprestimo.id, numero: p.numero },
          data: { dataVencimento: p.dataVencimento },
        });
      }
    }

    return novoDocumento;
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'ANEXAR_COMPROVANTE_LIBERACAO',
    entidade: 'Emprestimo',
    entidadeId: emprestimo.id,
    detalhes: {
      documentoId: documento.id,
      statusAnterior: emprestimo.status,
      ...(novoCronograma
        ? {
            vencimentosReajustados: true,
            primeiroVencimentoAnterior: emprestimo.primeiroVencimento,
            primeiroVencimentoNovo: novoCronograma[0].dataVencimento,
          }
        : {}),
    },
  });

  const atualizado = await prisma.emprestimo.findUnique({
    where: { id: emprestimo.id },
    include: {
      cliente: true,
      pacote: true,
      parcelas: { orderBy: { numero: 'asc' } },
      documentos: { orderBy: { createdAt: 'desc' } },
    },
  });

  res.status(201).json(atualizado && { ...atualizado, cliente: descriptografarCliente(atualizado.cliente) });
}

// Mudança manual de status é só pra CANCELAR (decisão de ADMIN — a rota já
// exige ADMIN). Os outros status têm caminho próprio e não podem ser forçados:
// ATIVO vem do comprovante de liberação, ATRASADO/ATIVO acompanham as parcelas
// (ver statusEmprestimo.service.ts) e QUITADO vem do último pagamento. Antes
// qualquer OPERADOR podia, pela API, marcar QUITADO sem pagamento nenhum ou
// "ressuscitar" um empréstimo cancelado.
const statusSchema = z.object({
  status: z.literal('CANCELADO', {
    errorMap: () => ({ message: 'Pela tela, um empréstimo só pode ser cancelado.' }),
  }),
});

export async function atualizarStatusEmprestimo(req: Request, res: Response) {
  const { status } = statusSchema.parse(req.body);

  const emprestimo = await prisma.emprestimo.findUnique({
    where: { id: req.params.id },
    include: { cliente: { select: { carteiraId: true } } },
  });
  if (!emprestimo) throw new NotFoundError('Empréstimo');
  if (!dentroDaCarteira(req, emprestimo.cliente.carteiraId)) throw new NotFoundError('Empréstimo');

  if (emprestimo.status === 'QUITADO') {
    throw new AppError('Este empréstimo já foi quitado e não pode ser cancelado.', 400);
  }
  if (emprestimo.status === 'CANCELADO') {
    throw new AppError('Este empréstimo já está cancelado.', 400);
  }

  const atualizado = await prisma.emprestimo.update({
    where: { id: req.params.id },
    data: { status },
  });

  // Cancelar também pode afetar a classificação bom/ruim do cliente.
  await recalcularClassificacaoCliente(atualizado.clienteId);

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_STATUS_EMPRESTIMO',
    entidade: 'Emprestimo',
    entidadeId: atualizado.id,
    detalhes: { statusAnterior: emprestimo.status, statusNovo: status },
  });

  res.json(atualizado);
}
