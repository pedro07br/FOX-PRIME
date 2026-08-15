import { Router } from 'express';
import * as usuarioController from '../controllers/usuario.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar, permitir('ADMIN'));

router.get('/', asyncHandler(usuarioController.listarUsuarios));
router.post('/', asyncHandler(usuarioController.criarUsuario));
router.put('/:id', asyncHandler(usuarioController.atualizarUsuario));

export default router;
