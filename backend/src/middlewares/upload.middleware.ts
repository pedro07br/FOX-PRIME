import fs from 'fs';
import multer, { FileFilterCallback } from 'multer';
import path from 'path';
import { NextFunction, Request, Response } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/errors';
import { assinaturaBinariaValida } from '../utils/fileSignature';

const uploadDir = env.UPLOAD_DIR;

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Allowlist de documentos aceitos (identidade, comprovantes, contratos).
// Extensão + mimetype barram a grande maioria dos uploads maliciosos
// "óbvios" (.exe, .sh, .php disfarçado), mas os dois vêm do que quem está
// enviando informa (é só renomear o arquivo e forjar o Content-Type da
// parte multipart) — por isso `validarAssinaturaArquivo` abaixo confere os
// bytes reais do arquivo já salvo, que não dá pra forjar da mesma forma.
const EXTENSOES_PERMITIDAS = new Set(['.pdf', '.jpg', '.jpeg', '.png', '.webp', '.doc', '.docx']);
const MIME_TYPES_PERMITIDOS = new Set([
  'application/pdf',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname).toLowerCase();
    const nomeSeguro = `${timestamp}-${Math.round(Math.random() * 1e9)}${ext}`;
    cb(null, nomeSeguro);
  },
});

function fileFilter(_req: Request, file: Express.Multer.File, cb: FileFilterCallback) {
  const ext = path.extname(file.originalname).toLowerCase();

  if (!EXTENSOES_PERMITIDAS.has(ext) || !MIME_TYPES_PERMITIDOS.has(file.mimetype)) {
    cb(new AppError('Tipo de arquivo não permitido. Envie PDF, imagem (JPG/PNG/WEBP) ou Word (DOC/DOCX).', 400));
    return;
  }

  cb(null, true);
}

export const upload = multer({
  storage,
  fileFilter,
  limits: { fileSize: env.MAX_UPLOAD_SIZE_MB * 1024 * 1024 },
});

/**
 * Roda DEPOIS de `upload.single('arquivo')` (o arquivo já está salvo em
 * disco nesse ponto) — confere se o conteúdo real bate com a extensão
 * declarada (ver utils/fileSignature.ts). Se não bater, apaga o arquivo
 * (não deixa lixo rejeitado no disco) e recusa a requisição. Quando o campo
 * de arquivo é opcional (ex: comprovante de pagamento) e ninguém anexou
 * nada, `req.file` nem existe — nesse caso não há o que checar, segue.
 */
export function validarAssinaturaArquivo(req: Request, _res: Response, next: NextFunction) {
  if (!req.file) return next();

  const ext = path.extname(req.file.filename).toLowerCase();

  if (!assinaturaBinariaValida(req.file.path, ext)) {
    fs.unlink(req.file.path, () => {
      // Falha ao apagar não deve travar a resposta de erro — só registra.
    });
    return next(
      new AppError(
        'O conteúdo do arquivo não corresponde ao tipo declarado. Confira se o arquivo não está corrompido ou renomeado incorretamente.',
        400,
      ),
    );
  }

  next();
}
