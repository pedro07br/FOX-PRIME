import { Router } from 'express';
import * as dashboardController from '../controllers/dashboard.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

// Dashboard e relatório da carteira: só ADMIN (pedido da empresa — números
// consolidados da operação não ficam visíveis pros outros cargos).
router.use(autenticar, permitir('ADMIN'));
router.get('/', asyncHandler(dashboardController.resumoDashboard));
router.get('/historico', asyncHandler(dashboardController.historicoDashboard));
router.get('/relatorio-carteira', asyncHandler(dashboardController.relatorioCarteira));
router.get('/relatorio-carteira/exportar', asyncHandler(dashboardController.exportarRelatorioCarteira));

export default router;
