import { env } from './config/env';
import { app } from './app';
import { prisma } from './config/prisma';
import { iniciarJobVerificacaoVencimentos } from './jobs/verificarVencimentos.job';

const servidor = app.listen(env.PORT, () => {
  console.log(`[SERVIDOR] Fox Prime API rodando na porta ${env.PORT} (${env.NODE_ENV})`);
  iniciarJobVerificacaoVencimentos();
});

// Desligamento gracioso: termina de responder o que já está em andamento e
// fecha a conexão com o banco antes de sair, em vez de derrubar tudo na
// marra quando a plataforma de hospedagem reinicia/atualiza o processo.
async function desligar(sinal: string) {
  console.log(`\n[SERVIDOR] ${sinal} recebido, encerrando...`);
  servidor.close(async () => {
    await prisma.$disconnect();
    console.log('[SERVIDOR] Encerrado.');
    process.exit(0);
  });

  // Se não conseguir fechar de forma limpa em 10s, força o encerramento.
  setTimeout(() => process.exit(1), 10_000).unref();
}

process.on('SIGTERM', () => desligar('SIGTERM'));
process.on('SIGINT', () => desligar('SIGINT'));
