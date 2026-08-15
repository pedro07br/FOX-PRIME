import ExcelJS from 'exceljs';
import { PassThrough } from 'stream';
import { describe, expect, it } from 'vitest';
import { gerarPdfTabela, gerarXlsxTabela, type TabelaRelatorio } from './relatorioExport.service';

// Resposta HTTP falsa: um PassThrough (stream Writable de verdade, do jeito
// que pdfkit/exceljs esperam) mais os métodos que o código chama.
function criarResFalso() {
  const stream = new PassThrough() as PassThrough & {
    setHeader: (k: string, v: string) => void;
    headers: Record<string, string>;
  };
  stream.headers = {};
  stream.setHeader = (k: string, v: string) => {
    stream.headers[k] = v;
  };
  return stream;
}

async function coletar(stream: PassThrough): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks);
}

const tabelaComDados: TabelaRelatorio = {
  titulo: 'Relatório de teste',
  subtitulo: 'Subtítulo de teste',
  colunas: [
    { chave: 'nome', titulo: 'Nome', peso: 2 },
    { chave: 'valor', titulo: 'Valor', peso: 1, formato: 'moeda' },
    { chave: 'data', titulo: 'Data', peso: 1, formato: 'data' },
  ],
  linhas: [
    { nome: 'Cliente A', valor: 1234.5, data: new Date(2026, 0, 15) },
    { nome: 'Cliente B', valor: 987.65, data: new Date(2026, 1, 20) },
  ],
};

const tabelaVazia: TabelaRelatorio = {
  titulo: 'Relatório vazio',
  colunas: [{ chave: 'x', titulo: 'X' }],
  linhas: [],
};

describe('gerarPdfTabela', () => {
  it('gera um PDF válido (assinatura %PDF-) com o Content-Type e Content-Disposition corretos', async () => {
    const res = criarResFalso();
    gerarPdfTabela(res as never, 'meu-relatorio', tabelaComDados);
    const buffer = await coletar(res);

    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    expect(res.headers['Content-Type']).toBe('application/pdf');
    expect(res.headers['Content-Disposition']).toBe('attachment; filename="meu-relatorio.pdf"');
  });

  it('não quebra com tabela vazia (0 linhas)', async () => {
    const res = criarResFalso();
    gerarPdfTabela(res as never, 'vazio', tabelaVazia);
    const buffer = await coletar(res);

    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
    expect(buffer.length).toBeGreaterThan(0);
  });

  it('pagina corretamente com muitas linhas (não trava nem gera um PDF corrompido)', async () => {
    const tabelaGrande: TabelaRelatorio = {
      ...tabelaComDados,
      linhas: Array.from({ length: 200 }, (_, i) => ({
        nome: `Cliente ${i + 1}`,
        valor: 100 + i,
        data: new Date(2026, 0, 1),
      })),
    };

    const res = criarResFalso();
    gerarPdfTabela(res as never, 'grande', tabelaGrande);
    const buffer = await coletar(res);

    expect(buffer.subarray(0, 5).toString()).toBe('%PDF-');
    // Um PDF de várias páginas é bem maior que o de 2 linhas — checagem
    // grosseira de que o conteúdo todo saiu (não truncou no meio).
    expect(buffer.length).toBeGreaterThan(3000);
  });
});

describe('gerarXlsxTabela', () => {
  it('gera um .xlsx válido, com cabeçalho e valores no tipo certo (número/data reais, não texto)', async () => {
    const res = criarResFalso();
    const fim = coletar(res);
    await gerarXlsxTabela(res as never, 'meu-relatorio', tabelaComDados);
    const buffer = await fim;

    expect(buffer.subarray(0, 2).toString()).toBe('PK'); // assinatura de zip (xlsx é um zip)
    expect(res.headers['Content-Type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(res.headers['Content-Disposition']).toBe('attachment; filename="meu-relatorio.xlsx"');

    // Round-trip: lê o próprio arquivo gerado de volta e confere os dados.
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    const sheet = workbook.worksheets[0];

    expect(sheet.getRow(1).getCell(1).value).toBe('Nome');
    expect(sheet.getRow(1).getCell(2).value).toBe('Valor');
    expect(sheet.getRow(2).getCell(1).value).toBe('Cliente A');
    expect(sheet.getRow(2).getCell(2).value).toBe(1234.5);
    expect(sheet.getColumn(2).numFmt).toBe('"R$" #,##0.00');
    expect(sheet.getColumn(3).numFmt).toBe('dd/mm/yyyy');
    expect(sheet.rowCount).toBe(3); // 1 cabeçalho + 2 linhas
  });

  it('não quebra com tabela vazia (0 linhas) — só não aplica autoFilter', async () => {
    const res = criarResFalso();
    const fim = coletar(res);
    await gerarXlsxTabela(res as never, 'vazio', tabelaVazia);
    const buffer = await fim;

    expect(buffer.subarray(0, 2).toString()).toBe('PK');

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    expect(workbook.worksheets[0].rowCount).toBe(1); // só o cabeçalho
  });

  it('valores nulos viram célula vazia, não a string "null"', async () => {
    const tabelaComNulo: TabelaRelatorio = {
      titulo: 'Teste nulo',
      colunas: [{ chave: 'obs', titulo: 'Observação' }],
      linhas: [{ obs: null }],
    };

    const res = criarResFalso();
    const fim = coletar(res);
    await gerarXlsxTabela(res as never, 'nulo', tabelaComNulo);
    const buffer = await fim;

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as never);
    const valor = workbook.worksheets[0].getRow(2).getCell(1).value;
    expect(valor === null || valor === undefined).toBe(true);
  });
});
