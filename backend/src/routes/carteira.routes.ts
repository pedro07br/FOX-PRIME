import { Router } from 'express';
import * as carteiraController from '../controllers/carteira.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { permitir } from '../middlewares/permission.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.use(autenticar);

// Um OPERADOR não precisa (nem deve) ver a lista completa de carteiras, só
// opera dentro da própria (que ele já recebe em /auth/me). LIBERACAO enxerga
// todas as carteiras (igual ADMIN) só pra leitura — precisa saber onde cada
// cliente está cadastrado pra conferir antes de liberar — mas não gerencia
// (criar/editar/apagar carteira continua exclusivo de ADMIN).
router.get('/', permitir('ADMIN', 'LIBERACAO'), asyncHandler(carteiraController.listarCarteiras));
router.get('/:id', permitir('ADMIN', 'LIBERACAO'), asyncHandler(carteiraController.obterCarteira));
router.post('/', permitir('ADMIN'), asyncHandler(carteiraController.criarCarteira));
router.put('/:id', permitir('ADMIN'), asyncHandler(carteiraController.atualizarCarteira));
router.delete('/:id', permitir('ADMIN'), asyncHandler(carteiraController.removerCarteira));

export default router;
