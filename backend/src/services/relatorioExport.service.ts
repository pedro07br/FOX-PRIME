import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Response } from 'express';

/**
 * Formato "genérico" de tabela usado por todos os relatórios — cada
 * relatório (empréstimos, inadimplência, financeiro...) só monta esse
 * objeto; a exportação em PDF/Excel é sempre a mesma lógica compartilhada
 * aqui, então adicionar um novo relatório no futuro não exige escrever
 * renderização de novo.
 */
export interface ColunaRelatorio {
  chave: string;
  titulo: string;
  /** Peso relativo da largura da coluna (não é uma unidade fixa). */
  peso?: number;
  formato?: 'texto' | 'moeda' | 'data' | 'numero';
}

export interface TabelaRelatorio {
  titulo: string;
  subtitulo?: string;
  colunas: ColunaRelatorio[];
  linhas: Record<string, unknown>[];
}

const COR_MARCA = '#8a6614';
const COR_TEXTO = '#1a1a1a';
const COR_TEXTO_CLARO = '#6b6b6b';
const COR_LINHA_PAR = '#f7f5f0';

function formatarDataBr(valor: unknown): string {
  const data = valor instanceof Date ? valor : new Date(String(valor));
  if (Number.isNaN(data.getTime())) return '-';
  return data.toLocaleDateString('pt-BR');
}

function formatarMoedaBr(valor: unknown): string {
  return Number(valor ?? 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatarCelulaPdf(valor: unknown, formato?: ColunaRelatorio['formato']): string {
  if (valor === null || valor === undefined || valor === '') return '-';
  if (formato === 'moeda') return formatarMoedaBr(valor);
  if (formato === 'data') return formatarDataBr(valor);
  if (formato === 'numero') return Number(valor).toLocaleString('pt-BR');
  return String(valor);
}

function distribuirLargura(colunas: ColunaRelatorio[], larguraUtil: number): number[] {
  const somaPesos = colunas.reduce((s, c) => s + (c.peso ?? 1), 0) || 1;
  return colunas.map((c) => ((c.peso ?? 1) / somaPesos) * larguraUtil);
}

/**
 * Neutraliza "CSV/Excel formula injection" (CWE-1236): campos de texto que
 * vêm de dado digitado pelo cliente (nome, observações...) podem conter um
 * valor começando com `=`, `+`, `-`, `@` ou tab — o Excel/LibreOffice/Google
 * Sheets trata célula assim como fórmula ao ABRIR o arquivo, mesmo a gente
 * nunca tendo gravado uma fórmula de verdade (é o próprio programa que
 * reinterpreta o texto). Um "nome" tipo `=HYPERLINK("http://...")` ou pior
 * (DDE, chamada de comando) rodaria na máquina de quem abrir o relatório
 * exportado. Prefixar com apóstrofo é a mitigação padrão: força a célula a
 * ser lida como texto puro, nunca como fórmula, sem mudar o que aparece
 * visualmente pra quem olha a planilha.
 */
function sanitizarCelulaTexto(valor: string): string {
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
}

/**
 * Gera um PDF tabular (paisagem — mais espaço horizontal pra relatórios com
 * bastante coluna) e envia direto na resposta HTTP via stream.
 */
export function gerarPdfTabela(res: Response, nomeArquivo: string, tabela: TabelaRelatorio): void {
  const MARGEM = 36;
  const doc = new PDFDocument({ margin: MARGEM, size: 'A4', layout: 'landscape' });
  const larguraPagina = doc.page.width;
  const alturaPagina = doc.page.height;
  const larguraUtil = larguraPagina - MARGEM * 2;
  const larguras = distribuirLargura(tabela.colunas, larguraUtil);
  const ALTURA_LINHA = 20;

  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}.pdf"`);
  doc.pipe(res);

  doc.fontSize(14).fillColor(COR_TEXTO).text('Fox Prime Pay', MARGEM, MARGEM);
  doc.fontSize(11).fillColor(COR_TEXTO).text(tabela.titulo, MARGEM, MARGEM + 18);
  if (tabela.subtitulo) {
    doc.fontSize(8).fillColor(COR_TEXTO_CLARO).text(tabela.subtitulo, MARGEM, MARGEM + 34, { width: larguraUtil });
  }
  doc.fontSize(7).fillColor(COR_TEXTO_CLARO).text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, MARGEM, MARGEM + 46);

  let y = MARGEM + 64;

  function desenharCabecalho() {
    doc.rect(MARGEM, y, larguraUtil, ALTURA_LINHA).fill(COR_MARCA);
    let x = MARGEM;
    doc.fontSize(8).fillColor('#ffffff');
    tabela.colunas.forEach((col, i) => {
      doc.text(col.titulo, x + 4, y + 6, { width: larguras[i] - 8, ellipsis: true, lineBreak: false });
      x += larguras[i];
    });
    y += ALTURA_LINHA;
  }

  desenharCabecalho();

  tabela.linhas.forEach((linha, idx) => {
    if (y + ALTURA_LINHA > alturaPagina - MARGEM) {
      doc.addPage();
      y = MARGEM;
      desenharCabecalho();
    }

    if (idx % 2 === 1) {
      doc.rect(MARGEM, y, larguraUtil, ALTURA_LINHA).fill(COR_LINHA_PAR);
    }

    let x = MARGEM;
    doc.fontSize(8).fillColor(COR_TEXTO);
    tabela.colunas.forEach((col, i) => {
      const texto = formatarCelulaPdf(linha[col.chave], col.formato);
      doc.text(texto, x + 4, y + 6, { width: larguras[i] - 8, ellipsis: true, lineBreak: false });
      x += larguras[i];
    });
    y += ALTURA_LINHA;
  });

  if (tabela.linhas.length === 0) {
    doc.fontSize(9).fillColor(COR_TEXTO_CLARO).text('Nenhum registro encontrado.', MARGEM, y + 10);
  }

  doc.end();
}

/** Gera um .xlsx (valores como número/data reais, não texto formatado — dá pra somar/filtrar direto no Excel). */
export async function gerarXlsxTabela(res: Response, nomeArquivo: string, tabela: TabelaRelatorio): Promise<void> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Fox Prime Pay';
  workbook.created = new Date();

  // Nome da aba tem limite de 31 caracteres no Excel.
  const sheet = workbook.addWorksheet((tabela.titulo || 'Relatório').slice(0, 31));

  sheet.columns = tabela.colunas.map((col) => ({
    header: col.titulo,
    key: col.chave,
    width: Math.max(10, Math.round((col.peso ?? 1) * 16)),
    style:
      col.formato === 'moeda'
        ? { numFmt: '"R$" #,##0.00' }
        : col.formato === 'data'
          ? { numFmt: 'dd/mm/yyyy' }
          : undefined,
  }));

  const linhaCabecalho = sheet.getRow(1);
  linhaCabecalho.font = { bold: true, color: { argb: 'FFFFFFFF' } };
  linhaCabecalho.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF8A6614' } };

  for (const linha of tabela.linhas) {
    const linhaFormatada: Record<string, unknown> = {};
    for (const col of tabela.colunas) {
      const valor = linha[col.chave];
      if (valor === null || valor === undefined) {
        linhaFormatada[col.chave] = null;
      } else if (col.formato === 'moeda' || col.formato === 'numero') {
        linhaFormatada[col.chave] = Number(valor);
      } else if (col.formato === 'data') {
        linhaFormatada[col.chave] = valor instanceof Date ? valor : new Date(String(valor));
      } else {
        linhaFormatada[col.chave] = sanitizarCelulaTexto(String(valor));
      }
    }
    sheet.addRow(linhaFormatada);
  }

  if (tabela.colunas.length > 0 && tabela.linhas.length > 0) {
    const ultimaColuna = sheet.getColumn(tabela.colunas.length).letter;
    sheet.autoFilter = { from: 'A1', to: `${ultimaColuna}1` };
  }

  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="${nomeArquivo}.xlsx"`);

  await workbook.xlsx.write(res);
  res.end();
}
