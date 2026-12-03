import { Router } from 'express';
import * as emprestimoController from '../controllers/emprestimo.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { upload, validarAssinaturaArquivo } from '../middlewares/upload.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

// Leitura liberada a qualquer papel autenticado, dentro do escopo de carteira
// (LIBERACAO precisa ver o histórico de empréstimos pra decidir se libera um
// novo ou renovação; VENDEDOR vê só os da própria carteira). Criar contrato:
// ADMIN, OPERADOR e VENDEDOR. Cancelar: só ADMIN. Anexar o comprovante de
// liberação (que ativa o empréstimo): ADMIN, OPERADOR e LIBERACAO — o
// VENDEDOR não libera dinheiro.
router.get('/', asyncHandler(emprestimoController.listarEmprestimos));
router.get('/:id', asyncHandler(emprestimoController.obterEmprestimo));
router.post('/', permitir('ADMIN', 'OPERADOR', 'VENDEDOR'), asyncHandler(emprestimoController.criarEmprestimo));
// Só cancelamento, só ADMIN — ver atualizarStatusEmprestimo.
router.patch(
  '/:id/status',
  permitir('ADMIN'),
  asyncHandler(emprestimoController.atualizarStatusEmprestimo),
);
router.post(
  '/:id/comprovante',
  permitir('ADMIN', 'OPERADOR', 'LIBERACAO'),
  upload.single('arquivo'),
  validarAssinaturaArquivo,
  asyncHandler(emprestimoController.anexarComprovanteLiberacao),
);

export default router;
