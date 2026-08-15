#!/bin/sh
# Ponto de entrada do container do backend:
# 1. Aplica as migrations pendentes no banco (seguro pra produção — não
#    pede confirmação nem gera migration nova, só aplica o que já existe
#    em prisma/migrations).
# 2. Sobe o servidor.
#
# Não roda o seed automaticamente aqui de propósito — criar o usuário
# admin é uma ação única, disparada manualmente (ver README, seção Docker).
set -e

# Se algum comando foi passado explicitamente (ex: `docker compose run
# backend npx prisma migrate dev --name init` ou `... backend sh`), roda só
# ele em vez do fluxo padrão — útil pra comandos administrativos pontuais
# (gerar migration, seed, abrir um shell pra debug) sem precisar mexer no
# Dockerfile.
if [ "$#" -gt 0 ]; then
  exec "$@"
fi

echo "[entrypoint] Aplicando migrations do banco..."
npx prisma migrate deploy

echo "[entrypoint] Iniciando servidor..."
exec node dist/server.js
