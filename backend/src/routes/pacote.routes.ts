import { Router } from 'express';
import * as pacoteController from '../controllers/pacote.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

// Leitura liberada para ADMIN e OPERADOR (o formulário de novo empréstimo
// precisa listar os pacotes disponíveis para qualquer usuário autenticado).
router.get('/', asyncHandler(pacoteController.listarPacotes));
router.get('/:id', asyncHandler(pacoteController.obterPacote));

// Cadastro/edição do catálogo de pacotes segue a política da empresa —
// restrito a ADMIN.
router.post('/', permitir('ADMIN'), asyncHandler(pacoteController.criarPacote));
router.put('/:id', permitir('ADMIN'), asyncHandler(pacoteController.atualizarPacote));
router.delete('/:id', permitir('ADMIN'), asyncHandler(pacoteController.removerPacote));

export default router;
