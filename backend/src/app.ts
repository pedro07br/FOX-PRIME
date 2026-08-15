import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env';
import { errorMiddleware } from './middlewares/error.middleware';
import { apiRateLimiter } from './middlewares/rateLimit.middleware';
import routes from './routes';

export const app = express();

// Em produção, o app quase sempre roda atrás de um proxy reverso/load
// balancer (Nginx, Cloudflare, ELB...). Sem isso, o rate limiter enxergaria
// o IP do proxy em vez do IP real do cliente — na prática, um único usuário
// travando o limite bloquearia todo mundo. TRUST_PROXY=false desliga isso
// se o deploy for direto, sem proxy na frente.
if (env.NODE_ENV === 'production' && process.env.TRUST_PROXY !== 'false') {
  app.set('trust proxy', 1);
}

app.use(helmet());
app.use(
  cors({
    origin: env.CORS_ORIGIN,
    credentials: true,
  }),
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true, limit: '1mb' }));
app.use('/api', apiRateLimiter);

app.get('/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

app.use('/api', routes);

app.use((req, res) => {
  res.status(404).json({ erro: `Rota não encontrada: ${req.method} ${req.originalUrl}` });
});

app.use(errorMiddleware);
