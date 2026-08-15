import { Router } from 'express';
import * as emprestimoController from '../controllers/emprestimo.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { upload } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/', asyncHandler(emprestimoController.listarEmprestimos));
router.get('/:id', asyncHandler(emprestimoController.obterEmprestimo));
router.post('/', asyncHandler(emprestimoController.criarEmprestimo));
router.patch('/:id/status', asyncHandler(emprestimoController.atualizarStatusEmprestimo));
router.post(
  '/:id/comprovante',
  upload.single('arquivo'),
  asyncHandler(emprestimoController.anexarComprovanteLiberacao),
);

export default router;
