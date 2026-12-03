import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { garantirCarteiraAtiva } from '../services/carteira.service';
import {
  descriptografarCliente,
  hashParaBuscaDigitos,
  prepararClienteParaSalvar,
} from '../services/clienteCripto.service';
import {
  classificacaoEfetiva,
  recalcularClassificacaoCliente,
  recalcularClassificacaoClientes,
  type ClassificacaoCliente,
} from '../services/classificacaoCliente.service';
import { detectarAlteracoes, type AlteracaoCampo } from '../services/clienteAlteracao.service';
import { apenasDigitos, criptografar, descriptografar } from '../utils/crypto';
import {
  cpfValidoEstrito,
  formatarCEP,
  formatarCPF,
  formatarTelefone,
  normalizarRG,
  validarCEP,
  validarRG,
  validarTelefone,
} from '../utils/validators';
import { carteiraParaNovoCliente, dentroDaCarteira, escopoCarteiraCliente } from '../utils/escopoCarteira';

/**
 * Campos opcionais aceitam vazio ("") ou null pra "apagar" o valor — o
 * formulário de edição manda "" quando a pessoa limpa um campo. Sem esse
 * pré-processamento, `z.coerce.date()`/`z.coerce.number()` transformavam
 * null em 01/01/1970 e 0, e "" em data inválida.
 */
function vazioParaNull(valor: unknown) {
  if (valor === null) return null;
  if (typeof valor === 'string' && valor.trim() === '') return null;
  return valor;
}

const textoOpcional = z.preprocess(vazioParaNull, z.string().trim().max(500).nullable().optional());

/**
 * Campo opcional com validação + formato padrão: vazio continua virando
 * null (pra apagar), e o que vier preenchido precisa passar na validação e
 * é gravado sempre no mesmo formato (ex: telefone "(21) 98393-2593").
 */
function documentoOpcional(validar: (v: string) => boolean, formatar: (v: string) => string, mensagem: string) {
  return z.preprocess(
    vazioParaNull,
    z
      .string()
      .trim()
      .refine(validar, { message: mensagem })
      .transform(formatar)
      .nullable()
      .optional(),
  );
}

// Data de nascimento: não pode ser no futuro nem absurda (erro de digitação
// tipo 0199 em vez de 1990).
const DATA_NASCIMENTO_MINIMA = new Date('1900-01-01T00:00:00Z');

const camposCliente = {
  nomeCompleto: z.string().trim().min(3, { message: 'Informe o nome completo (mínimo 3 letras).' }),
  cpf: z
    .string()
    .trim()
    .refine(cpfValidoEstrito, { message: 'CPF inválido. Confira os 11 números.' })
    .transform(formatarCPF),
  rg: documentoOpcional(validarRG, normalizarRG, 'RG inválido. Use só números (o último pode ser X).'),
  dataNascimento: z.preprocess(
    vazioParaNull,
    z.coerce
      .date()
      .refine((d) => d >= DATA_NASCIMENTO_MINIMA && d <= new Date(), {
        message: 'Data de nascimento inválida.',
      })
      .nullable()
      .optional(),
  ),
  telefone: documentoOpcional(validarTelefone, formatarTelefone, 'Telefone inválido. Use DDD + número, ex: (21) 98393-2593.'),
  whatsapp: documentoOpcional(validarTelefone, formatarTelefone, 'WhatsApp inválido. Use DDD + número, ex: (21) 98393-2593.'),
  email: z.preprocess(
    vazioParaNull,
    z
      .string()
      .trim()
      .refine((v) => z.string().email().safeParse(v).success, { message: 'E-mail inválido.' })
      .nullable()
      .optional(),
  ),
  cep: documentoOpcional(validarCEP, formatarCEP, 'CEP inválido. Use 8 números, ex: 01310-100.'),
  endereco: textoOpcional,
  numero: textoOpcional,
  complemento: textoOpcional,
  bairro: textoOpcional,
  cidade: textoOpcional,
  estado: z.preprocess(
    vazioParaNull,
    z
      .string()
      .trim()
      .toUpperCase()
      .refine((v) => /^[A-Z]{2}$/.test(v), { message: 'Estado inválido. Use a sigla com 2 letras, ex: RJ.' })
      .nullable()
      .optional(),
  ),
  profissao: textoOpcional,
  renda: z.preprocess(vazioParaNull, z.coerce.number().nonnegative().nullable().optional()),
  observacoes: z.preprocess(vazioParaNull, z.string().trim().max(5000).nullable().optional()),
  // Modelo, cor e placa do veículo atual — texto livre.
  veiculo: textoOpcional,
  // Só tem efeito pra ADMIN/LIBERACAO (ver carteiraParaNovoCliente) — um
  // OPERADOR ou VENDEDOR pode até mandar esse campo, mas o servidor ignora e
  // usa a carteira dele mesmo, sempre.
  carteiraId: z.string().nullable().optional(),
};

const clienteSchema = z.object(camposCliente);

// Na edição tudo é opcional (atualização parcial) e vem junto um motivo
// livre ("mudou de casa", "trocou de carro") que vai pro histórico e
// aparece pra quem cobra.
const atualizarClienteSchema = z
  .object(camposCliente)
  .partial()
  .extend({ motivoAlteracao: z.preprocess(vazioParaNull, z.string().trim().max(500).nullable().optional()) });

/**
 * Busca de clientes com campos cifrados:
 * - nome: continua "contains" (busca parcial), pois não é cifrado.
 * - código: se o termo for um número inteiro, tenta bater com o código.
 * - CPF/telefone: como estão cifrados, só é possível busca EXATA (via hash),
 *   não busca parcial. Ex: buscar "123" não encontra um telefone que termina
 *   em 123 — é preciso digitar o CPF ou telefone completo.
 */
const CLASSIFICACOES_VALIDAS: ClassificacaoCliente[] = ['NEUTRO', 'BOM', 'RUIM'];

export async function listarClientes(req: Request, res: Response) {
  const busca = String(req.query.busca ?? '').trim();
  const pagina = Math.max(1, Number(req.query.pagina ?? 1));
  const tamanhoPagina = Math.min(100, Number(req.query.tamanhoPagina ?? 20));
  const classificacaoFiltro = String(req.query.classificacao ?? '').toUpperCase();

  const condicoesBusca: Record<string, unknown>[] = [];

  if (busca) {
    condicoesBusca.push({ nomeCompleto: { contains: busca } });

    if (/^\d+$/.test(busca)) {
      condicoesBusca.push({ codigo: Number(busca) });
    }

    const digitos = apenasDigitos(busca);
    if (digitos.length >= 8) {
      const hash = hashParaBuscaDigitos(digitos);
      condicoesBusca.push({ cpfHash: hash });
      condicoesBusca.push({ telefoneHash: hash });
    }
  }

  // A classificação "efetiva" é manual (quando definida) OU automática —
  // então filtrar por ela exige checar as duas colunas.
  const andConditions: Record<string, unknown>[] = [];
  if (condicoesBusca.length > 0) andConditions.push({ OR: condicoesBusca });
  if (CLASSIFICACOES_VALIDAS.includes(classificacaoFiltro as ClassificacaoCliente)) {
    andConditions.push({
      OR: [
        { classificacaoManual: classificacaoFiltro },
        { AND: [{ classificacaoManual: null }, { classificacaoAutomatica: classificacaoFiltro }] },
      ],
    });
  }
  // Operador só vê a própria carteira; admin vê tudo (ou filtra por
  // ?carteiraId= se quiser uma carteira específica). Ver escopoCarteira.ts.
  andConditions.push(escopoCarteiraCliente(req));

  const where = andConditions.length > 0 ? { AND: andConditions } : {};

  const [clientes, total] = await Promise.all([
    prisma.cliente.findMany({
      where,
      orderBy: { nomeCompleto: 'asc' },
      skip: (pagina - 1) * tamanhoPagina,
      take: tamanhoPagina,
      include: {
        carteira: { select: { id: true, nome: true } },
        criadoPor: { select: { id: true, nome: true } },
      },
    }),
    prisma.cliente.count({ where }),
  ]);

  res.json({
    dados: clientes.map((c) => {
      const decifrado = descriptografarCliente(c);
      return { ...decifrado, classificacao: classificacaoEfetiva(c) };
    }),
    total,
    pagina,
    tamanhoPagina,
  });
}

export async function obterCliente(req: Request, res: Response) {
  const cliente = await prisma.cliente.findUnique({
    where: { id: req.params.id },
    include: {
      documentos: {
        orderBy: { createdAt: 'desc' },
        include: { enviadoPor: { select: { id: true, nome: true } } },
      },
      emprestimos: {
        orderBy: { createdAt: 'desc' },
        include: { criadoPor: { select: { id: true, nome: true } } },
      },
      carteira: { select: { id: true, nome: true } },
      criadoPor: { select: { id: true, nome: true } },
    },
  });

  if (!cliente) throw new NotFoundError('Cliente');
  // Não usa ForbiddenError aqui de propósito: se responder "proibido" em vez
  // de "não encontrado", confirma pra quem não tem acesso que aquele id
  // existe (útil pra enumerar clientes de outras carteiras por tentativa).
  if (!dentroDaCarteira(req, cliente.carteiraId)) throw new NotFoundError('Cliente');

  const parcelas = await prisma.parcela.findMany({
    where: { emprestimo: { clienteId: cliente.id } },
  });

  // Recalcula (e persiste) a classificação automática ao abrir o perfil —
  // além de reagir aos eventos que já disparam o recálculo (pagamento, job
  // de vencimento, mudança de status), isso também "cura" registros antigos
  // que ainda não tinham passado por nenhum desses gatilhos.
  const classificacaoAutomatica = await recalcularClassificacaoCliente(cliente.id);

  const totalEmprestado = cliente.emprestimos.reduce((s, e) => s + Number(e.valorLiberado), 0);
  const totalPago = parcelas.reduce((s, p) => s + Number(p.valorPago), 0);
  const totalEmAberto = parcelas
    .filter((p) => p.status !== 'PAGO' && p.status !== 'CANCELADO')
    .reduce((s, p) => s + (Number(p.valorAtualizado) - Number(p.valorPago)), 0);

  res.json({
    ...descriptografarCliente(cliente),
    classificacao: classificacaoEfetiva({ ...cliente, classificacaoAutomatica }),
    resumoFinanceiro: {
      totalEmprestado,
      totalPago,
      totalEmAberto,
      parcelasPagas: parcelas.filter((p) => p.status === 'PAGO').length,
      parcelasPendentes: parcelas.filter((p) => p.status === 'PENDENTE').length,
      parcelasAtrasadas: parcelas.filter((p) => p.status === 'ATRASADO').length,
    },
  });
}

export async function criarCliente(req: Request, res: Response) {
  const dados = clienteSchema.parse(req.body);

  // OPERADOR e VENDEDOR só cadastram na própria carteira, sempre — o campo
  // do corpo da requisição (se vier) é ignorado nesse caso. ADMIN e
  // LIBERACAO escolhem livremente.
  const carteiraId = carteiraParaNovoCliente(req, dados.carteiraId);
  if (carteiraId === undefined) {
    throw new AppError(
      'Seu usuário ainda não está ligado a nenhuma carteira. Peça a um administrador para definir sua carteira antes de cadastrar clientes.',
      400,
    );
  }
  // ADMIN/LIBERACAO escolhem a carteira: confere que existe e está ativa.
  // (OPERADOR/VENDEDOR usam a própria, que já foi atribuída pelo ADMIN.)
  if (carteiraId && carteiraId !== req.usuario?.carteiraId) await garantirCarteiraAtiva(carteiraId);

  const paraSalvar = prepararClienteParaSalvar({ ...dados, email: dados.email || null, carteiraId });

  const cliente = await prisma.cliente.create({
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    data: { ...(paraSalvar as any), criadoPorId: req.usuario?.sub ?? null },
    include: {
      carteira: { select: { id: true, nome: true } },
      criadoPor: { select: { id: true, nome: true } },
    },
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_CLIENTE',
    entidade: 'Cliente',
    entidadeId: cliente.id,
  });

  res.status(201).json({ ...descriptografarCliente(cliente), classificacao: classificacaoEfetiva(cliente) });
}

export async function atualizarCliente(req: Request, res: Response) {
  const { motivoAlteracao, ...dados } = atualizarClienteSchema.parse(req.body);

  const clienteExistente = await prisma.cliente.findUnique({ where: { id: req.params.id } });
  if (!clienteExistente) throw new NotFoundError('Cliente');
  if (!dentroDaCarteira(req, clienteExistente.carteiraId)) throw new NotFoundError('Cliente');

  // Só ADMIN pode mudar a carteira de um cliente — um OPERADOR editando um
  // cliente da própria carteira não pode "transferir" ele pra outra.
  if (req.usuario?.role !== 'ADMIN') {
    delete dados.carteiraId;
  } else if (dados.carteiraId && dados.carteiraId !== clienteExistente.carteiraId) {
    await garantirCarteiraAtiva(dados.carteiraId);
  }

  // O formulário manda o cadastro inteiro; grava (e registra no histórico)
  // só o que mudou de fato.
  const alteracoes = detectarAlteracoes(descriptografarCliente(clienteExistente), dados);

  if (alteracoes.length === 0) {
    res.json({ ...descriptografarCliente(clienteExistente), classificacao: classificacaoEfetiva(clienteExistente) });
    return;
  }

  const dadosAlterados = Object.fromEntries(
    alteracoes.map(({ campo }) => [campo, dados[campo as keyof typeof dados]]),
  );
  const paraSalvar = prepararClienteParaSalvar(dadosAlterados);

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const cliente = await prisma.cliente.update({
    where: { id: req.params.id },
    data: { ...(paraSalvar as any), dadosAlteradosEm: new Date() },
  });

  // No histórico, carteira aparece pelo nome (o id não diz nada pra quem lê).
  const alteracoesParaHistorico = await Promise.all(
    alteracoes.map(async (a) => {
      if (a.campo !== 'carteiraId') return a;
      const nomes = await prisma.carteira.findMany({
        where: { id: { in: [a.antes, a.depois].filter((v): v is string => !!v) } },
        select: { id: true, nome: true },
      });
      const nome = (id: string | null) => (id ? (nomes.find((n) => n.id === id)?.nome ?? id) : null);
      return { ...a, antes: nome(a.antes), depois: nome(a.depois) };
    }),
  );

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_CLIENTE',
    entidade: 'Cliente',
    entidadeId: cliente.id,
    detalhes: {
      camposAlterados: alteracoes.map((a) => a.campo),
      motivo: motivoAlteracao ?? null,
      // Valores anterior/novo são dados pessoais (endereço, telefone...):
      // vão cifrados, igual ficam na tabela de clientes.
      valoresCifrados: criptografar(JSON.stringify(alteracoesParaHistorico)),
    },
  });

  res.json({ ...descriptografarCliente(cliente), classificacao: classificacaoEfetiva(cliente) });
}

/**
 * Histórico de alterações do cadastro (quem mudou, quando, o quê, de qual
 * valor pra qual, e o motivo) — é o que permite a quem cobra saber que o
 * cliente mudou de endereço/telefone/veículo. Leitura liberada pra todo
 * papel que pode ver o cliente.
 */
export async function listarAlteracoesCliente(req: Request, res: Response) {
  const cliente = await prisma.cliente.findUnique({
    where: { id: req.params.id },
    select: { id: true, carteiraId: true },
  });
  if (!cliente) throw new NotFoundError('Cliente');
  if (!dentroDaCarteira(req, cliente.carteiraId)) throw new NotFoundError('Cliente');

  const logs = await prisma.logAuditoria.findMany({
    where: { entidade: 'Cliente', entidadeId: cliente.id, acao: 'UPDATE_CLIENTE' },
    orderBy: { createdAt: 'desc' },
    take: 50,
    include: { usuario: { select: { id: true, nome: true } } },
  });

  res.json(
    logs.map((log) => {
      const detalhes = (log.detalhes ?? {}) as {
        camposAlterados?: string[];
        motivo?: string | null;
        valoresCifrados?: string | null;
      };

      // Registros antigos (antes desta tela existir) só têm a lista de
      // campos enviados, sem valores — devolve alteracoes: null nesse caso.
      let alteracoes: AlteracaoCampo[] | null = null;
      if (detalhes.valoresCifrados) {
        try {
          alteracoes = JSON.parse(descriptografar(detalhes.valoresCifrados) ?? 'null');
        } catch {
          alteracoes = null;
        }
      }

      return {
        id: log.id,
        data: log.createdAt,
        usuario: log.usuario,
        camposAlterados: detalhes.camposAlterados ?? [],
        motivo: detalhes.motivo ?? null,
        alteracoes,
      };
    }),
  );
}

/**
 * Ajusta (ou limpa) a sobreposição manual da classificação de um cliente.
 * Passar `classificacaoManual: null` volta a classificação a depender só
 * do cálculo automático.
 */
const classificacaoManualSchema = z.object({
  classificacaoManual: z.enum(['NEUTRO', 'BOM', 'RUIM']).nullable(),
});

export async function atualizarClassificacaoManual(req: Request, res: Response) {
  const { classificacaoManual } = classificacaoManualSchema.parse(req.body);

  const clienteExistente = await prisma.cliente.findUnique({ where: { id: req.params.id } });
  if (!clienteExistente) throw new NotFoundError('Cliente');

  const cliente = await prisma.cliente.update({
    where: { id: req.params.id },
    data: { classificacaoManual },
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_CLASSIFICACAO_CLIENTE',
    entidade: 'Cliente',
    entidadeId: cliente.id,
    detalhes: { classificacaoManual },
  });

  res.json({ ...descriptografarCliente(cliente), classificacao: classificacaoEfetiva(cliente) });
}

/**
 * Recalcula a classificação automática (bom/ruim/neutro) de todos os
 * clientes de uma vez.
 *
 * A classificação normalmente é mantida em dia por gatilhos pontuais
 * (pagamento registrado, job de vencimento, mudança manual de status de
 * empréstimo/parcela — ver classificacaoCliente.service.ts), e a tela de
 * detalhe do cliente também recalcula sempre que é aberta. Esse endpoint
 * existe como uma rede de segurança manual: cobre qualquer cliente que por
 * algum motivo não tenha passado por nenhum desses gatilhos (dado antigo,
 * importação, etc.) sem precisar abrir um por um — útil especialmente antes
 * de auditar a tela "Clientes bons/ruins", que lê o valor já calculado em
 * vez de recalcular na hora (recalcular a lista inteira a cada carregamento
 * seria caro).
 */
export async function recalcularTodasClassificacoes(req: Request, res: Response) {
  const escopo = escopoCarteiraCliente(req);
  const clientes = await prisma.cliente.findMany({
    where: escopo,
    select: { id: true },
  });

  await recalcularClassificacaoClientes(clientes.map((c) => c.id));

  const [bom, ruim, neutro] = await Promise.all([
    prisma.cliente.count({
      where: { AND: [escopo, { OR: [{ classificacaoManual: 'BOM' }, { AND: [{ classificacaoManual: null }, { classificacaoAutomatica: 'BOM' }] }] }] },
    }),
    prisma.cliente.count({
      where: { AND: [escopo, { OR: [{ classificacaoManual: 'RUIM' }, { AND: [{ classificacaoManual: null }, { classificacaoAutomatica: 'RUIM' }] }] }] },
    }),
    prisma.cliente.count({
      where: { AND: [escopo, { OR: [{ classificacaoManual: 'NEUTRO' }, { AND: [{ classificacaoManual: null }, { classificacaoAutomatica: 'NEUTRO' }] }] }] },
    }),
  ]);

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'RECALCULAR_CLASSIFICACOES',
    entidade: 'Cliente',
    entidadeId: 'TODOS',
    detalhes: { totalClientes: clientes.length, bom, ruim, neutro },
  });

  res.json({ totalClientes: clientes.length, bom, ruim, neutro });
}

export async function removerCliente(req: Request, res: Response) {
  const cliente = await prisma.cliente.findUnique({ where: { id: req.params.id } });
  if (!cliente) throw new NotFoundError('Cliente');

  await prisma.cliente.delete({ where: { id: req.params.id } });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'DELETE_CLIENTE',
    entidade: 'Cliente',
    entidadeId: req.params.id,
  });

  res.status(204).send();
}
