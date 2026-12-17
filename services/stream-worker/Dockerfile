# syntax=docker/dockerfile:1
# =============================================================================
# stream-worker — изолированный воркер (чистый JS, без нативных модулей).
# Логи пишутся в общую папку ./logs (монтируется в compose).
# =============================================================================

FROM node:20-alpine AS build
WORKDIR /app
COPY services/stream-worker/package.json ./
RUN npm install
COPY services/stream-worker/src ./src
RUN npx tsc src/index.ts \
  --outDir dist \
  --target ES2022 \
  --module NodeNext \
  --moduleResolution NodeNext \
  --skipLibCheck \
  --esModuleInterop

FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
RUN mkdir -p /app/logs && chown node:node /app/logs

COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/package.json ./package.json

USER node
CMD ["node", "dist/index.js"]
