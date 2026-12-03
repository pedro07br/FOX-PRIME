import { Router } from 'express';
import * as pagamentoController from '../controllers/pagamento.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { upload, validarAssinaturaArquivo } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/', permitir('ADMIN', 'OPERADOR', 'LIBERACAO'), asyncHandler(pagamentoController.listarHistoricoPagamentos));
// upload.single('arquivo') deixa o anexo opcional: sem multer o corpo teria
// que ser JSON puro; com multer, o campo de arquivo simplesmente fica
// ausente (req.file undefined) quando o cliente não anexa nada, e os demais
// campos continuam chegando normalmente em req.body (como string, coeridos
// pelo Zod igual antes). Restrito a ADMIN/OPERADOR — LIBERACAO não registra
// pagamento, só anexa comprovante de liberação (rota separada).
router.post(
  '/',
  permitir('ADMIN', 'OPERADOR'),
  upload.single('arquivo'),
  validarAssinaturaArquivo,
  asyncHandler(pagamentoController.registrarPagamento),
);

export default router;
