import { Request, Response } from 'express';
import { z } from 'zod';
import { registrarLog } from '../services/auditoria.service';
import * as relatorioService from '../services/relatorio.service';
import { inicioDoDiaNegocio, intervaloVencimentoHoje, meiaNoiteAposVencimento } from '../services/calculo.service';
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

// "Hoje"/"mês atual" no fuso de Brasília, não no fuso do servidor (Docker roda em UTC).
function inicioDoMesAtual(): Date {
  const { inicio: hoje } = intervaloVencimentoHoje();
  return inicioDoDiaNegocio(new Date(Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), 1)));
}

function fimDoDiaAtual(): Date {
  const { inicio: hoje } = intervaloVencimentoHoje();
  return new Date(meiaNoiteAposVencimento(hoje).getTime() - 1);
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
  // dataInicio/dataFim chegam como dia de calendário (meia-noite UTC);
  // dataPagamento tem hora. Convertendo para o dia inteiro em Brasília, o
  // período "até hoje" passa a incluir os pagamentos de hoje (antes o filtro
  // parava em 21:00 do dia anterior).
  const dataInicio = filtros.dataInicio ? inicioDoDiaNegocio(filtros.dataInicio) : inicioDoMesAtual();
  const dataFim = filtros.dataFim
    ? new Date(meiaNoiteAposVencimento(filtros.dataFim).getTime() - 1)
    : fimDoDiaAtual();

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
