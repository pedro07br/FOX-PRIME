import { Router } from 'express';
import * as notificacaoController from '../controllers/notificacao.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/', asyncHandler(notificacaoController.listar));
router.patch('/:id/lida', asyncHandler(notificacaoController.marcarComoLida));
router.patch('/marcar-todas-lidas', asyncHandler(notificacaoController.marcarTodas));

export default router;
