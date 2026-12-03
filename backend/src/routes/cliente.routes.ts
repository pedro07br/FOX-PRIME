import { Router } from 'express';
import * as clienteController from '../controllers/cliente.controller';
import * as documentoController from '../controllers/documento.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { upload, validarAssinaturaArquivo } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

// Leitura liberada pra qualquer papel autenticado (sempre dentro do escopo
// de carteira — OPERADOR/VENDEDOR só veem a própria), inclusive LIBERACAO, que
// confere o cliente antes de liberar um empréstimo novo ou renovação.
// Cadastrar cliente (e anexar os documentos dele): ADMIN, OPERADOR,
// LIBERACAO e VENDEDOR. Editar cadastro: só ADMIN/OPERADOR.
router.get('/', asyncHandler(clienteController.listarClientes));
router.get('/:id', asyncHandler(clienteController.obterCliente));
// Histórico de alterações do cadastro — leitura pra qualquer papel que
// enxergue o cliente (quem cobra precisa saber que o endereço mudou).
router.get('/:id/alteracoes', asyncHandler(clienteController.listarAlteracoesCliente));
router.post('/', permitir('ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR'), asyncHandler(clienteController.criarCliente));
router.put('/:id', permitir('ADMIN', 'OPERADOR'), asyncHandler(clienteController.atualizarCliente));
router.patch(
  '/:id/classificacao',
  permitir('ADMIN'),
  asyncHandler(clienteController.atualizarClassificacaoManual),
);
// Recalcula bom/ruim/neutro de todos os clientes de uma vez — rede de
// segurança manual para além dos gatilhos automáticos (ver comentário no
// controller). Rota fixa, sem conflito com "/:id" (métodos diferentes).
router.post(
  '/recalcular-classificacoes',
  permitir('ADMIN'),
  asyncHandler(clienteController.recalcularTodasClassificacoes),
);
router.delete('/:id', permitir('ADMIN'), asyncHandler(clienteController.removerCliente));

// Documentos do cliente
router.get('/:clienteId/documentos', asyncHandler(documentoController.listarDocumentosPorCliente));
router.post(
  '/:clienteId/documentos',
  permitir('ADMIN', 'OPERADOR', 'LIBERACAO', 'VENDEDOR'),
  upload.single('arquivo'),
  validarAssinaturaArquivo,
  asyncHandler(documentoController.uploadDocumento),
);

export default router;
