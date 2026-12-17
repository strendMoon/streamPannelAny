# syntax=docker/dockerfile:1
# =============================================================================
# frontend — сборка статики Vite + раздача через Nginx (порт 8080).
# Проксирует /api/, /api/docs и /socket.io/ на api-gateway.
# =============================================================================

FROM node:20-alpine AS build
WORKDIR /app
COPY frontend/package.json ./
RUN npm install
COPY frontend ./
RUN npx vite build

FROM nginx:alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
