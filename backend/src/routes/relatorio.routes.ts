import { Router } from 'express';
import * as relatorioController from '../controllers/relatorio.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

// Relatórios exportam dados sensíveis em lote (CPF, telefone, histórico
// financeiro de todos os clientes de uma vez) — um risco de exposição bem
// maior do que navegar cliente por cliente na tela normal, então restrito a
// ADMIN mesmo que os dados individualmente já sejam visíveis pra OPERADOR.
router.use(autenticar, permitir('ADMIN'));

router.get('/emprestimos', asyncHandler(relatorioController.exportarEmprestimos));
router.get('/inadimplencia', asyncHandler(relatorioController.exportarInadimplencia));
router.get('/financeiro', asyncHandler(relatorioController.exportarFinanceiro));
router.get('/classificacao', asyncHandler(relatorioController.exportarClassificacao));
router.get('/extrato-cliente/:clienteId', asyncHandler(relatorioController.exportarExtratoCliente));

export default router;
