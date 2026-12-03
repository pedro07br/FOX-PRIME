import { Router } from 'express';
import * as parcelaController from '../controllers/parcela.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

// VENDEDOR não trabalha com cobrança (inadimplência, parcelas avulsas) — ele
// vê as parcelas só dentro do detalhe do empréstimo.
router.use(autenticar, permitir('ADMIN', 'OPERADOR', 'LIBERACAO'));

router.get('/', asyncHandler(parcelaController.listarParcelas));
router.get('/atrasadas', asyncHandler(parcelaController.listarParcelasAtrasadas));
router.get('/:id', asyncHandler(parcelaController.obterParcela));
// Edição manual de parcela (observações, status PENDENTE/ATRASADO/CANCELADO)
// é restrita a ADMIN — marcar como paga é só via /pagamentos.
router.put('/:id', permitir('ADMIN'), asyncHandler(parcelaController.atualizarParcela));

export default router;
