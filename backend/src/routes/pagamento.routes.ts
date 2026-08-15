import { Router } from 'express';
import * as pagamentoController from '../controllers/pagamento.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/', asyncHandler(pagamentoController.listarHistoricoPagamentos));
router.post('/', asyncHandler(pagamentoController.registrarPagamento));

export default router;
