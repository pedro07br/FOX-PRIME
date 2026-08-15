/**
 * Configuração centralizada de variáveis de ambiente.
 *
 * Nenhuma variável sensível (segredos, chaves de criptografia) tem valor
 * padrão embutido no código. Se algo obrigatório estiver faltando, o
 * servidor recusa iniciar com uma mensagem clara — em vez de subir com um
 * segredo previsível ou se comportar de forma inesperada mais tarde.
 */
import 'dotenv/config';

function obrigatoria(nome: string): string {
  const valor = process.env[nome];
  if (!valor || valor.trim() === '') {
    console.error(`\n[CONFIGURAÇÃO] Variável de ambiente obrigatória ausente: ${nome}`);
    console.error('Configure o arquivo .env antes de iniciar o servidor (veja .env.example).\n');
    process.exit(1);
  }
  return valor;
}

const NODE_ENV = process.env.NODE_ENV || 'development';
const producao = NODE_ENV === 'production';

const JWT_SECRET = obrigatoria('JWT_SECRET');
const ENCRYPTION_KEY = obrigatoria('ENCRYPTION_KEY');
const HASH_KEY = obrigatoria('HASH_KEY');

if (producao && JWT_SECRET.length < 32) {
  console.error('\n[CONFIGURAÇÃO] JWT_SECRET muito curto para produção (mínimo 32 caracteres).');
  console.error('Gere um valor forte, ex: openssl rand -hex 32\n');
  process.exit(1);
}

if (!/^[0-9a-fA-F]{64}$/.test(ENCRYPTION_KEY)) {
  console.error('\n[CONFIGURAÇÃO] ENCRYPTION_KEY deve ter exatamente 64 caracteres hexadecimais (32 bytes, AES-256).');
  console.error('Gere com: openssl rand -hex 32\n');
  process.exit(1);
}

if (!/^[0-9a-fA-F]{64}$/.test(HASH_KEY)) {
  console.error('\n[CONFIGURAÇÃO] HASH_KEY deve ter exatamente 64 caracteres hexadecimais (32 bytes).');
  console.error('Gere com: openssl rand -hex 32\n');
  process.exit(1);
}

if (producao && (!process.env.CORS_ORIGIN || process.env.CORS_ORIGIN.trim() === '')) {
  console.warn(
    '\n[CONFIGURAÇÃO] CORS_ORIGIN não definido em produção — por padrão nenhuma origem de produção será aceita. ' +
      'Configure CORS_ORIGIN com o(s) domínio(s) do frontend.\n',
  );
}

export const env = {
  NODE_ENV,
  producao,
  DATABASE_URL: obrigatoria('DATABASE_URL'),
  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  ENCRYPTION_KEY,
  HASH_KEY,
  PORT: Number(process.env.PORT || 3333),
  CORS_ORIGIN: (process.env.CORS_ORIGIN || 'http://localhost:5173')
    .split(',')
    .map((origem) => origem.trim())
    .filter(Boolean),
  UPLOAD_DIR: process.env.UPLOAD_DIR || './uploads',
  MAX_UPLOAD_SIZE_MB: Number(process.env.MAX_UPLOAD_SIZE_MB || 10),
  VENCIMENTO_CRON: process.env.VENCIMENTO_CRON || '*/15 * * * *',
};
