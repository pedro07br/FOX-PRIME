import fs from 'fs';
import multer, { FileFilterCallback } from 'multer';
import path from 'path';
import { Request } from 'express';
import { env } from '../config/env';
import { AppError } from '../utils/errors';

const uploadDir = env.UPLOAD_DIR;

if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// Allowlist de documentos aceitos (identidade, comprovantes, contratos).
// Validar extensão + mimetype barra a grande maioria dos uploads maliciosos
// "óbvios" (.exe, .sh, .php disfarçado). Não é uma verificação de conteúdo
// real (magic bytes) — para elevar ainda mais a segurança no futuro, vale
// adicionar uma checagem de assinatura binária do arquivo.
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
