# syntax=docker/dockerfile:1
# =============================================================================
# api-gateway — multi-stage. Автоприменение миграций + seed при старте.
# =============================================================================

# ---- deps (нативные модули: argon2) ----
FROM node:20-slim AS deps
WORKDIR /app
RUN apt-get update \
  && apt-get install -y --no-install-recommends python3 make g++ \
  && rm -rf /var/lib/apt/lists/*
COPY services/api-gateway/package.json ./
RUN npm install

# ---- build ----
FROM node:20-slim AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY services/api-gateway/prisma ./prisma
COPY services/api-gateway/src ./src
RUN npx prisma generate --schema prisma/schema.prisma
RUN npx tsc src/index.ts \
  --outDir dist \
  --target ES2022 \
  --module NodeNext \
  --moduleResolution NodeNext \
  --skipLibCheck \
  --esModuleInterop

# ---- runtime (непривилегированный пользователь node) ----
FROM node:20-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN mkdir -p /app/logs && chown node:node /app/logs

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/prisma ./prisma
COPY --from=build --chown=node:node /app/package.json ./package.json
COPY services/api-gateway/docker-entrypoint.sh /usr/local/bin/entrypoint.sh
RUN chmod +x /usr/local/bin/entrypoint.sh

USER node
EXPOSE 3000
CMD ["/usr/local/bin/entrypoint.sh"]
