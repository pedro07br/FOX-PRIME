import jwt from 'jsonwebtoken';
import { env } from '../config/env';
import type { Role } from './papeis';

export interface TokenPayload {
  sub: string; // id do usuario
  role: Role;
  nome: string;
  // Só relevante pra OPERADOR/VENDEDOR — carteira única que ele enxerga. ADMIN ignora
  // esse valor (acesso total independente dele vir preenchido ou não).
  // Revalidado a cada requisição em auth.middleware.ts, igual ao role.
  carteiraId?: string | null;
}

export function assinarToken(payload: TokenPayload): string {
  return jwt.sign(payload, env.JWT_SECRET, { expiresIn: env.JWT_EXPIRES_IN } as jwt.SignOptions);
}

export function verificarToken(token: string): TokenPayload {
  return jwt.verify(token, env.JWT_SECRET) as TokenPayload;
}
