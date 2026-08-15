import { Request, Response } from 'express';
import { z } from 'zod';
import { registrarLog } from '../services/auditoria.service';
import * as relatorioService from '../services/relatorio.service';
import { gerarPdfTabela, gerarXlsxTabela, type TabelaRelatorio } from '../services/relatorioExport.service';

const formatoSchema = z.enum(['pdf', 'xlsx']).default('pdf');

async function exportarTabela(
  req: Request,
  res: Response,
  formato: 'pdf' | 'xlsx',
  nomeArquivo: string,
  tabela: TabelaRelatorio,
  tipoRelatorio: string,
) {
  await registrarLog({
    usuarioId: req.usuario?.sub,
    acao: 'EXPORT_RELATORIO',
    entidade: 'Relatorio',
    entidadeId: tipoRelatorio,
    detalhes: { formato, linhas: tabela.linhas.length },
  });

  if (formato === 'xlsx') {
    await gerarXlsxTabela(res, nomeArquivo, tabela);
  } else {
    gerarPdfTabela(res, nomeArquivo, tabela);
  }
}

const filtrosEmprestimosSchema = z.object({
  formato: formatoSchema,
  status: z.enum(['EM_ANALISE', 'ATIVO', 'QUITADO', 'ATRASADO', 'CANCELADO']).optional(),
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
});

export async function exportarEmprestimos(req: Request, res: Response) {
  const filtros = filtrosEmprestimosSchema.parse(req.query);
  const tabela = await relatorioService.relatorioEmprestimos(filtros);
  await exportarTabela(req, res, filtros.formato, 'relatorio-emprestimos', tabela, 'emprestimos');
}

const filtrosSimplesSchema = z.object({ formato: formatoSchema });

export async function exportarInadimplencia(req: Request, res: Response) {
  const filtros = filtrosSimplesSchema.parse(req.query);
  const tabela = await relatorioService.relatorioInadimplencia();
  await exportarTabela(req, res, filtros.formato, 'relatorio-inadimplencia', tabela, 'inadimplencia');
}

function inicioDoMesAtual(): Date {
  const hoje = new Date();
  return new Date(hoje.getFullYear(), hoje.getMonth(), 1);
}

function fimDoDiaAtual(): Date {
  const hoje = new Date();
  hoje.setHours(23, 59, 59, 999);
  return hoje;
}

const filtrosFinanceiroSchema = z.object({
  formato: formatoSchema,
  dataInicio: z.coerce.date().optional(),
  dataFim: z.coerce.date().optional(),
});

export async function exportarFinanceiro(req: Request, res: Response) {
  const filtros = filtrosFinanceiroSchema.parse(req.query);
  // Sem período informado, assume o mês corrente — evita puxar a base de
  // pagamentos inteira sem querer.
  const dataInicio = filtros.dataInicio ?? inicioDoMesAtual();
  const dataFim = filtros.dataFim ?? fimDoDiaAtual();

  const tabela = await relatorioService.relatorioFinanceiro({ dataInicio, dataFim });
  await exportarTabela(req, res, filtros.formato, 'relatorio-financeiro', tabela, 'financeiro');
}

export async function exportarExtratoCliente(req: Request, res: Response) {
  const filtros = filtrosSimplesSchema.parse(req.query);
  const tabela = await relatorioService.relatorioExtratoCliente(req.params.clienteId);
  await exportarTabela(req, res, filtros.formato, `extrato-cliente-${req.params.clienteId}`, tabela, 'extrato-cliente');
}

const filtrosClassificacaoSchema = z.object({
  formato: formatoSchema,
  classificacao: z.enum(['NEUTRO', 'BOM', 'RUIM']).optional(),
});

export async function exportarClassificacao(req: Request, res: Response) {
  const filtros = filtrosClassificacaoSchema.parse(req.query);
  const tabela = await relatorioService.relatorioClassificacao(filtros.classificacao);
  await exportarTabela(req, res, filtros.formato, 'relatorio-classificacao', tabela, 'classificacao');
}
