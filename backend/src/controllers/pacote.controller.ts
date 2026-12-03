import { Request, Response } from 'express';
import { z } from 'zod';
import { prisma } from '../config/prisma';
import { AppError, NotFoundError } from '../utils/errors';
import { registrarLog } from '../services/auditoria.service';
import { calcularValorTotalEmprestimo, VALOR_TOTAL_MAXIMO } from '../services/calculo.service';

/**
 * Pacotes de empréstimo: modelos pré-definidos (ex: "R$500 — 10x diário")
 * seguindo as políticas da empresa. Todo empréstimo novo referencia um
 * pacote — é o pacote que define valor, juros, quantidade de parcelas, tipo
 * de contrato e horário-limite; o cadastro de empréstimo não aceita mais
 * esses valores digitados livremente (ver emprestimo.controller.ts).
 */
const pacoteSchema = z.object({
  nome: z.string().min(2),
  descricao: z.string().optional(),
  valorPrincipal: z.coerce.number().positive(),
  taxaJuros: z.coerce.number().min(0).max(9999.9999, 'Taxa de juros acima do limite (9.999,9999%).'),
  tipoJuros: z.enum(['SIMPLES', 'COMPOSTO', 'TOTAL']).default('SIMPLES'),
  quantidadeParcelas: z.coerce.number().int().positive().max(999),
  tipoContrato: z.enum(['MENSAL', 'DIARIO']).default('MENSAL'),
  horaLimitePagamento: z.string().regex(/^\d{2}:\d{2}$/).default('18:00'),
  multaAtrasoPercentual: z.coerce.number().min(0).default(2),
  jurosAtrasoDiaPercentual: z.coerce.number().min(0).default(0.033),
  // Multa por hora de atraso no mesmo dia do vencimento (entre o horário-
  // limite e meia-noite) — ver calculo.service.ts. limiteVezes=0 (o padrão)
  // desativa essa camada inteira.
  multaHoraAtrasoTipo: z.enum(['FIXO', 'PERCENTUAL']).default('FIXO'),
  multaHoraAtrasoValor: z.coerce.number().min(0).default(0),
  multaHoraAtrasoLimiteVezes: z.coerce.number().int().min(0).max(24).default(0),
  ativo: z.boolean().default(true),
});

/**
 * Calcula o resumo financeiro do pacote: valor total/juros/parcela que o
 * cliente pagaria ao final, nas condições cadastradas. Só leitura, nunca
 * lança erro — usada tanto para mostrar o resumo (listagem/detalhe) quanto,
 * antes de gravar, para checar o teto de segurança (ver validarTeto abaixo).
 */
function calcularResumo(dados: {
  valorPrincipal: number;
  taxaJuros: number;
  tipoJuros: 'SIMPLES' | 'COMPOSTO' | 'TOTAL';
  quantidadeParcelas: number;
}) {
  const resultado = calcularValorTotalEmprestimo({
    valorLiberado: dados.valorPrincipal,
    taxaJuros: dados.taxaJuros,
    tipoJuros: dados.tipoJuros,
    quantidadeParcelas: dados.quantidadeParcelas,
  });

  return {
    valorJurosEstimado: resultado.valorJuros,
    valorTotalEstimado: resultado.valorTotal,
    valorParcelaEstimado: resultado.valorParcela,
  };
}

/**
 * Só chamada nos caminhos de escrita (criar/atualizar pacote) — uma
 * combinação de juros COMPOSTO + taxa alta + muitas parcelas cresce
 * exponencialmente e, sem essa checagem, só falharia lá na frente, ao criar
 * um empréstimo com esse pacote, com um erro cru de banco em vez de uma
 * mensagem clara aqui. Não é chamada nos caminhos de leitura (listar/obter)
 * — um pacote antigo que porventura já exceda o teto continua sendo
 * exibido normalmente, só não pode ser criado/editado para um valor pior.
 */
function validarTeto(resumo: { valorTotalEstimado: number }) {
  if (resumo.valorTotalEstimado > VALOR_TOTAL_MAXIMO) {
    throw new AppError(
      `Com esses valores, o total pago pelo cliente ficaria em ${resumo.valorTotalEstimado.toLocaleString('pt-BR', {
        style: 'currency',
        currency: 'BRL',
      })}, alto demais para o sistema registrar. Revise a taxa de juros, o tipo de juros (composto cresce muito rápido com várias parcelas) ou a quantidade de parcelas.`,
      400,
    );
  }
}

function comResumo<T extends { valorPrincipal: unknown; taxaJuros: unknown; tipoJuros: 'SIMPLES' | 'COMPOSTO' | 'TOTAL'; quantidadeParcelas: number }>(
  pacote: T,
) {
  const resumo = calcularResumo({
    valorPrincipal: Number(pacote.valorPrincipal),
    taxaJuros: Number(pacote.taxaJuros),
    tipoJuros: pacote.tipoJuros,
    quantidadeParcelas: pacote.quantidadeParcelas,
  });
  return { ...pacote, ...resumo };
}

export async function listarPacotes(req: Request, res: Response) {
  const apenasAtivos = req.query.ativos === 'true';

  const pacotes = await prisma.pacoteEmprestimo.findMany({
    where: apenasAtivos ? { ativo: true } : undefined,
    orderBy: { nome: 'asc' },
  });

  res.json(pacotes.map(comResumo));
}

export async function obterPacote(req: Request, res: Response) {
  const pacote = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!pacote) throw new NotFoundError('Pacote de empréstimo');
  res.json(comResumo(pacote));
}

export async function criarPacote(req: Request, res: Response) {
  const dados = pacoteSchema.parse(req.body);
  validarTeto(calcularResumo(dados));

  const pacote = await prisma.pacoteEmprestimo.create({ data: dados });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'CREATE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: pacote.id,
  });

  res.status(201).json(comResumo(pacote));
}

export async function atualizarPacote(req: Request, res: Response) {
  const dados = pacoteSchema.partial().parse(req.body);

  const existente = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Pacote de empréstimo');

  // Junta o que veio no PATCH com o que já existia antes de validar o teto —
  // uma atualização parcial (ex: só mudando a taxa) precisa ser checada com
  // os outros campos (quantidade de parcelas etc.) como estão hoje no banco.
  validarTeto(
    calcularResumo({
      valorPrincipal: Number(dados.valorPrincipal ?? existente.valorPrincipal),
      taxaJuros: Number(dados.taxaJuros ?? existente.taxaJuros),
      tipoJuros: dados.tipoJuros ?? existente.tipoJuros,
      quantidadeParcelas: dados.quantidadeParcelas ?? existente.quantidadeParcelas,
    }),
  );

  const pacote = await prisma.pacoteEmprestimo.update({
    where: { id: req.params.id },
    data: dados,
  });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'UPDATE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: pacote.id,
  });

  res.json(comResumo(pacote));
}

export async function removerPacote(req: Request, res: Response) {
  const existente = await prisma.pacoteEmprestimo.findUnique({ where: { id: req.params.id } });
  if (!existente) throw new NotFoundError('Pacote de empréstimo');

  // Se o pacote já foi usado em algum empréstimo, não apaga (manteria o
  // histórico consistente) — só desativa, e ele some das listagens de
  // pacotes ativos usadas no formulário de novo empréstimo.
  const emUso = await prisma.emprestimo.count({ where: { pacoteId: req.params.id } });
  if (emUso > 0) {
    const pacote = await prisma.pacoteEmprestimo.update({
      where: { id: req.params.id },
      data: { ativo: false },
    });

    await registrarLog({
      usuarioId: req.usuario?.sub,
      acao: 'DESATIVAR_PACOTE',
      entidade: 'PacoteEmprestimo',
      entidadeId: pacote.id,
      detalhes: { motivo: 'em uso por empréstimos existentes' },
    });

    res.json({ ...pacote, mensagem: 'Pacote já usado em empréstimos: apenas desativado, não removido.' });
    return;
  }

  await prisma.pacoteEmprestimo.delete({ where: { id: req.params.id } });

  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'DELETE_PACOTE',
    entidade: 'PacoteEmprestimo',
    entidadeId: req.params.id,
  });

  res.status(204).send();
}
