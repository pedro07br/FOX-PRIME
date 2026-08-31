# syntax=docker/dockerfile:1

# ============================================================
# Etapa 1: build — instala dependências, gera o Prisma Client
# e compila o TypeScript.
# ============================================================
FROM node:22-slim AS build
WORKDIR /app

# openssl é exigido pelo query engine do Prisma (tanto pra gerar o client
# quanto em runtime).
RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
COPY prisma ./prisma

# --ignore-scripts evita que qualquer dependência rode scripts arbitrários
# no install (hardening contra supply-chain attack). Por isso o
# `prisma generate` roda explicitamente na linha seguinte, em vez de
# depender do postinstall automático do @prisma/client.
RUN npm ci --ignore-scripts
RUN npx prisma generate

COPY . .
RUN npm run build

# ============================================================
# Etapa 2: runtime — só o necessário pra rodar o servidor.
# ============================================================
FROM node:22-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production

RUN apt-get update -y \
    && apt-get install -y --no-install-recommends openssl ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd -r foxprime && useradd -r -g foxprime foxprime

COPY --from=build /app/package.json ./
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/prisma ./prisma
COPY --from=build /app/dist ./dist
# prisma/seed.ts roda via `tsx` direto contra o TypeScript original (não
# passa pelo `tsc`/dist — ver rootDir em tsconfig.json), e importa arquivos
# de dentro de src/ (ex: utils/crypto.ts). Sem copiar src/ pra cá, `npm run
# seed` falha em produção com "Cannot find module" mesmo o resto do backend
# funcionando normalmente (que roda só a partir de dist/).
COPY --from=build /app/src ./src
COPY --from=build /app/tsconfig.json ./
COPY docker-entrypoint.sh ./

RUN chmod +x docker-entrypoint.sh \
    && mkdir -p /app/uploads \
    && chown -R foxprime:foxprime /app

# Roda como usuário sem privilégio — se algo comprometer o processo Node,
# ele não tem permissão de root dentro do container.
USER foxprime

EXPOSE 3333

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=5 \
    CMD node -e "fetch('http://localhost:3333/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

ENTRYPOINT ["./docker-entrypoint.sh"]
