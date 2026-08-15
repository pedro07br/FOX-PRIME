import { Router } from 'express';
import * as authController from '../controllers/auth.controller';
import { autenticar } from '../middlewares/auth.middleware';
import { loginRateLimiter } from '../middlewares/rateLimit.middleware';
import { asyncHandler } from '../utils/asyncHandler';

const router = Router();

router.post('/login', loginRateLimiter, asyncHandler(authController.login));
router.get('/me', autenticar, asyncHandler(authController.me));

export default router;
