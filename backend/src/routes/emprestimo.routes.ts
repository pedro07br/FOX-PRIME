import { Router } from 'express';
import * as emprestimoController from '../controllers/emprestimo.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { upload, validarAssinaturaArquivo } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

// Leitura liberada a qualquer papel autenticado (LIBERACAO precisa ver o
// histórico de empréstimos pra decidir se libera um novo ou renovação).
// Criar contrato e mudar status ficam restritos a ADMIN/OPERADOR — a única
// escrita que LIBERACAO pode fazer é anexar o comprovante abaixo.
router.get('/', asyncHandler(emprestimoController.listarEmprestimos));
router.get('/:id', asyncHandler(emprestimoController.obterEmprestimo));
router.post('/', permitir('ADMIN', 'OPERADOR'), asyncHandler(emprestimoController.criarEmprestimo));
// Só cancelamento, só ADMIN — ver atualizarStatusEmprestimo.
router.patch(
  '/:id/status',
  permitir('ADMIN'),
  asyncHandler(emprestimoController.atualizarStatusEmprestimo),
);
router.post(
  '/:id/comprovante',
  upload.single('arquivo'),
  validarAssinaturaArquivo,
  asyncHandler(emprestimoController.anexarComprovanteLiberacao),
);

export default router;
