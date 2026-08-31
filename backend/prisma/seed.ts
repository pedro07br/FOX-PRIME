import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import { PrismaClient } from '@prisma/client';
import { criptografar, hashParaBusca, normalizarEmail } from '../src/utils/crypto';

const prisma = new PrismaClient();

function gerarSenhaAleatoria(): string {
  // 16 caracteres alfanuméricos, gerados com CSPRNG — não previsível.
  return crypto.randomBytes(12).toString('base64url').slice(0, 16);
}

async function main() {
  const email = process.env.ADMIN_SEED_EMAIL || 'admin@foxprime.com';
  const emailHash = hashParaBusca(normalizarEmail(email));

  const existente = await prisma.usuario.findUnique({ where: { emailHash } });
  if (existente) {
    console.log(`Usuário admin já existe (${email}). Nada a fazer.`);
    return;
  }

  // Nunca cai num valor previsível tipo "admin123": ou vem de uma variável
  // de ambiente definida por você, ou é gerada aleatoriamente e mostrada
  // uma única vez aqui no terminal.
  const senhaGeradaAutomaticamente = !process.env.ADMIN_SEED_SENHA;
  const senha = process.env.ADMIN_SEED_SENHA || gerarSenhaAleatoria();
  const senhaHash = await bcrypt.hash(senha, 12);

  const admin = await prisma.usuario.create({
    data: {
      nome: 'Administrador',
      email: criptografar(email) as string,
      emailHash,
      senhaHash,
      role: 'ADMIN',
    },
  });

  console.log('\nUsuário admin criado com sucesso.');
  console.log(`  E-mail: ${email}`);
  if (senhaGeradaAutomaticamente) {
    console.log(`  Senha (gerada automaticamente, anote agora — não será mostrada de novo): ${senha}`);
  } else {
    console.log('  Senha: definida via ADMIN_SEED_SENHA.');
  }
  console.log(`  ID: ${admin.id}\n`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
