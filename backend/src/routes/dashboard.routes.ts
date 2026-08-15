import { Router } from 'express';
import * as dashboardController from '../controllers/dashboard.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);
router.get('/', asyncHandler(dashboardController.resumoDashboard));
router.get('/historico', asyncHandler(dashboardController.historicoDashboard));
router.get('/relatorio-carteira', asyncHandler(dashboardController.relatorioCarteira));
router.get('/relatorio-carteira/exportar', asyncHandler(dashboardController.exportarRelatorioCarteira));

export default router;
