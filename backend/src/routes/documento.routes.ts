import { Router } from 'express';
import * as documentoController from '../controllers/documento.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/:id/download', asyncHandler(documentoController.baixarDocumento));
router.delete('/:id', permitir('ADMIN'), asyncHandler(documentoController.removerDocumento));

export default router;
