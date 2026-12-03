import { Router } from 'express';
import * as notificacaoController from '../controllers/notificacao.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

// Notificações são de cobrança (vencimento/pagamento) — VENDEDOR não usa.
router.use(autenticar, permitir('ADMIN', 'OPERADOR', 'LIBERACAO'));

router.get('/', asyncHandler(notificacaoController.listar));
router.patch('/:id/lida', asyncHandler(notificacaoController.marcarComoLida));
router.patch('/marcar-todas-lidas', asyncHandler(notificacaoController.marcarTodas));

export default router;
