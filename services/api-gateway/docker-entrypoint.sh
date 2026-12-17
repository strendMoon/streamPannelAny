#!/bin/sh
set -e

echo "==> api-gateway: применяю миграции Prisma..."
npx prisma migrate deploy --schema prisma/schema.prisma

echo "==> api-gateway: seed тестовых пользователей (Admin/Admin, Streamer/Streamer)..."
npx tsx prisma/seed.ts || echo "==> seed завершился с предупреждением (не критично)"

echo "==> api-gateway: запуск сервера..."
exec node dist/index.js
