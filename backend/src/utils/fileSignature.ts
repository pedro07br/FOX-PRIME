import fs from 'fs';

/**
 * Assinatura binária ("magic bytes") de cada extensão aceita — os primeiros
 * bytes de um arquivo real desse tipo, sempre iguais independente do
 * conteúdo. Complementa a checagem de extensão/mimetype do
 * upload.middleware.ts: extensão e mimetype vêm do que o NAVEGADOR informa
 * (controlável por quem está enviando — é só renomear um .exe pra .pdf e
 * forjar o Content-Type da parte multipart), então sozinhos não garantem
 * que o conteúdo é mesmo do tipo declarado. Ler os bytes de verdade do
 * arquivo já salvo em disco não pode ser forjado da mesma forma.
 *
 * Cada regra é `{ offset, bytes }`: os `bytes` precisam aparecer exatamente
 * a partir da posição `offset` no arquivo. Uma extensão pode ter mais de uma
 * regra (ex: WEBP precisa bater em dois pontos diferentes do cabeçalho).
 */
const ASSINATURAS: Record<string, Array<{ offset: number; bytes: number[] }>> = {
  '.pdf': [{ offset: 0, bytes: [0x25, 0x50, 0x44, 0x46] }], // %PDF
  '.jpg': [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  '.jpeg': [{ offset: 0, bytes: [0xff, 0xd8, 0xff] }],
  '.png': [{ offset: 0, bytes: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] }],
  '.webp': [
    { offset: 0, bytes: [0x52, 0x49, 0x46, 0x46] }, // "RIFF"
    { offset: 8, bytes: [0x57, 0x45, 0x42, 0x50] }, // "WEBP"
  ],
  // Formato binário antigo do Word/Office (OLE Compound File) — .doc.
  '.doc': [{ offset: 0, bytes: [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1] }],
  // .docx é um .zip por baixo (Office Open XML) — a assinatura só confirma
  // "é um arquivo zip de verdade", não especificamente um Word válido (um
  // .xlsx ou .pptx renomeado passaria igual); ainda assim barra a grande
  // maioria dos casos reais (executável, script, texto puro disfarçado).
  '.docx': [{ offset: 0, bytes: [0x50, 0x4b, 0x03, 0x04] }],
};

/** Quantos bytes ler do arquivo — o suficiente pra cobrir a regra mais longe (offset + tamanho). */
const BYTES_A_LER = 16;

/**
 * Confere se o conteúdo real do arquivo em `caminho` bate com a assinatura
 * esperada para `extensao` (ex: `.pdf`). Extensão sem regra cadastrada é
 * tratada como inválida (nunca "passa" por padrão desconhecido).
 */
export function assinaturaBinariaValida(caminho: string, extensao: string): boolean {
  const regras = ASSINATURAS[extensao.toLowerCase()];
  if (!regras) return false;

  let fd: number;
  try {
    fd = fs.openSync(caminho, 'r');
  } catch {
    return false;
  }

  try {
    const buffer = Buffer.alloc(BYTES_A_LER);
    const bytesLidos = fs.readSync(fd, buffer, 0, BYTES_A_LER, 0);

    return regras.every((regra) => {
      if (regra.offset + regra.bytes.length > bytesLidos) return false;
      return regra.bytes.every((byte, i) => buffer[regra.offset + i] === byte);
    });
  } catch {
    return false;
  } finally {
    fs.closeSync(fd);
  }
}
