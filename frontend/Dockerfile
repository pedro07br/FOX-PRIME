# syntax=docker/dockerfile:1

# ============================================================
# Etapa 1: build — compila o React/Vite em arquivos estáticos.
# VITE_API_URL precisa ser conhecido em build time (o Vite embute
# variáveis VITE_* no bundle final, não lê env em runtime).
# ============================================================
FROM node:22-slim AS build
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .

ARG VITE_API_URL=http://localhost:3333/api
ENV VITE_API_URL=$VITE_API_URL

RUN npm run build

# ============================================================
# Etapa 2: runtime — serve os arquivos estáticos via nginx.
# ============================================================
FROM nginx:1.27-alpine AS runtime

COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=5 \
    CMD wget -qO- http://localhost/ >/dev/null || exit 1
