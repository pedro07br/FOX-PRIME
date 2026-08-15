import { Router } from 'express';
import * as clienteController from '../controllers/cliente.controller';
import * as documentoController from '../controllers/documento.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { upload } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

router.get('/', asyncHandler(clienteController.listarClientes));
router.get('/:id', asyncHandler(clienteController.obterCliente));
router.post('/', asyncHandler(clienteController.criarCliente));
router.put('/:id', asyncHandler(clienteController.atualizarCliente));
router.patch(
  '/:id/classificacao',
  permitir('ADMIN'),
  asyncHandler(clienteController.atualizarClassificacaoManual),
);
router.delete('/:id', permitir('ADMIN'), asyncHandler(clienteController.removerCliente));

// Documentos do cliente
router.get('/:clienteId/documentos', asyncHandler(documentoController.listarDocumentosPorCliente));
router.post(
  '/:clienteId/documentos',
  upload.single('arquivo'),
  asyncHandler(documentoController.uploadDocumento),
);

export default router;
