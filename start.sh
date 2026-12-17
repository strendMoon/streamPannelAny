#!/usr/bin/env bash
# =============================================================================
# StreamPanel — запуск всех сервисов одним действием.
#
#  1. Проверяет зависимости (Node.js, PostgreSQL, Redis).
#     Если чего-то нет — устанавливает (brew на macOS / apt-get на Linux).
#  2. Поднимает PostgreSQL/Redis, создаёт БД, ставит npm-зависимости,
#     применяет миграции + seed.
#  3. Запускает api-gateway, stream-worker и frontend в фоне.
# =============================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

GREEN='\033[0;32m'; YELLOW='\033[1;33m'; RED='\033[0;31m'; NC='\033[0m'
info() { echo -e "${GREEN}[stream-panel]${NC} $1"; }
warn() { echo -e "${YELLOW}[stream-panel]${NC} $1"; }
err()  { echo -e "${RED}[stream-panel]${NC} $1"; }

LOG_DIR="${TMPDIR:-/tmp}/stream-panel"
mkdir -p "$LOG_DIR"

DATABASE_URL="postgresql://streamer:streamer@localhost:5432/stream_panel?schema=public"

have() { command -v "$1" >/dev/null 2>&1; }

# =============================================================================
# Проверка / автоустановка зависимостей
# =============================================================================
install_via() { # $1=brew-пакет, $2=apt-пакет
  if have brew; then
    brew install "$1"
  elif have apt-get; then
    sudo apt-get update -y && sudo apt-get install -y "$2"
  else
    return 1
  fi
}

info "Проверка зависимостей..."

if ! have node; then
  warn "Node.js не найден — устанавливаю..."
  install_via node nodejs || { err "Не удалось установить Node.js автоматически. Установите вручную: https://nodejs.org"; exit 1; }
fi

if ! have npm; then
  warn "npm не найден — устанавливаю Node.js..."
  install_via node nodejs || { err "Не удалось установить npm автоматически."; exit 1; }
fi

if ! have psql && ! [ -x /opt/homebrew/opt/postgresql@16/bin/psql ]; then
  warn "PostgreSQL не найден — устанавливаю..."
  install_via postgresql@16 postgresql || { err "Не удалось установить PostgreSQL автоматически."; exit 1; }
fi

if ! have redis-cli; then
  warn "Redis не найден — устанавливаю..."
  install_via redis redis-server || { err "Не удалось установить Redis автоматически."; exit 1; }
fi

PSQL="$(command -v psql 2>/dev/null || echo /opt/homebrew/opt/postgresql@16/bin/psql)"

info "✓ Все зависимости на месте — запускаю сервис..."
echo ""

# =============================================================================
# 1. Стоп предыдущих инстансов
# =============================================================================
info "Останавливаю предыдущие инстансы (если есть)..."
lsof -ti:3000 2>/dev/null | xargs kill 2>/dev/null || true
lsof -ti:5173 2>/dev/null | xargs kill 2>/dev/null || true
pkill -f "services/stream-worker" 2>/dev/null || true
sleep 1

# =============================================================================
# 2. Запуск PostgreSQL и Redis
# =============================================================================
info "Запуск PostgreSQL и Redis..."
if have brew; then
  brew services start postgresql@16 >/dev/null 2>&1 || warn "Не удалось запустить postgresql@16 через brew"
  brew services start redis >/dev/null 2>&1 || warn "Не удалось запустить redis через brew"
elif have systemctl; then
  sudo systemctl start postgresql redis-server 2>/dev/null || true
fi

# =============================================================================
# 3. Создание БД (если нет)
# =============================================================================
info "Проверка базы данных..."
if ! "$PSQL" "postgresql://streamer:streamer@localhost:5432/stream_panel" -c "SELECT 1" >/dev/null 2>&1; then
  info "Создаю пользователя и базу stream_panel..."
  "$PSQL" postgres -c "CREATE USER streamer WITH PASSWORD 'streamer';" 2>/dev/null || true
  "$PSQL" postgres -c "CREATE DATABASE stream_panel OWNER streamer;" 2>/dev/null || true
fi

# =============================================================================
# 4. .env
# =============================================================================
if [ ! -f .env ]; then
  info "Создаю .env из .env.example..."
  cp .env.example .env
  warn "⚠️  Заполните .env: секреты JWT/ENCRYPTION_KEY и OAuth-креды провайдеров!"
fi

# =============================================================================
# 5. npm-зависимости
# =============================================================================
info "Установка npm-зависимостей (если node_modules отсутствует)..."
for d in services/api-gateway services/stream-worker frontend; do
  need_install=0
  [ -d "$d/node_modules" ] || need_install=1
  # Для рестрима в api-gateway нужны node-media-server и ffmpeg-static
  if [ "$d" = "services/api-gateway" ]; then
    [ -d "$d/node_modules/node-media-server" ] || need_install=1
    [ -d "$d/node_modules/ffmpeg-static" ] || need_install=1
  fi
  if [ "$need_install" = "0" ]; then
    info "  ✓ $d"
  else
    info "  npm install → $d"
    (cd "$d" && npm install) || { err "Ошибка установки в $d"; exit 1; }
  fi
done

# FFmpeg для рестрима (ffmpeg-static): догружаем бинарник, если install-скрипт не сработал
if [ ! -x "services/api-gateway/node_modules/ffmpeg-static/ffmpeg" ]; then
  if [ -f "services/api-gateway/node_modules/ffmpeg-static/install.js" ]; then
    info "  Догружаю FFmpeg для рестрима..."
    (cd services/api-gateway && node node_modules/ffmpeg-static/install.js || warn "Не удалось догрузить FFmpeg — рестрим будет недоступен")
  fi
fi

# =============================================================================
# 6. Миграции + seed
# =============================================================================
info "Применяю миграции БД и seed..."
(cd services/api-gateway && DATABASE_URL="$DATABASE_URL" npx prisma migrate deploy) \
  || { err "Ошибка миграций. Если меняли schema.prisma — выполните: npx prisma migrate dev"; exit 1; }
(cd services/api-gateway && DATABASE_URL="$DATABASE_URL" npx prisma db seed) || warn "Seed пропущен/не выполнился"

# =============================================================================
# 7. Запуск сервисов
# =============================================================================
info "Запуск api-gateway (порт 3000)..."
(cd services/api-gateway && nohup npx tsx src/index.ts > "$LOG_DIR/api-gateway.log" 2>&1 &)

info "Запуск stream-worker..."
(cd services/stream-worker && nohup npx tsx src/index.ts > "$LOG_DIR/stream-worker.log" 2>&1 &)

info "Запуск frontend (порт 5173)..."
(cd frontend && nohup npm run dev > "$LOG_DIR/frontend.log" 2>&1 &)

# =============================================================================
# 8. Проверка
# =============================================================================
info "Ожидание запуска (8 сек)..."
sleep 8

GW=$(curl -s -o /dev/null -w "%{http_code}" http://127.0.0.1:3000/health 2>/dev/null || echo 000)
FE=$(curl -s -o /dev/null -w "%{http_code}" http://localhost:5173/ 2>/dev/null || echo 000)

echo ""
[ "$GW" = "200" ] && info "✅ api-gateway  — http://127.0.0.1:3000 (health OK)" || warn "⚠️  api-gateway не ответил (HTTP $GW) — лог: $LOG_DIR/api-gateway.log"
[ "$FE" = "200" ] && info "✅ frontend     — http://localhost:5173" || warn "⚠️  frontend не ответил (HTTP $FE) — лог: $LOG_DIR/frontend.log"
echo ""
info "Вход:  Admin / Admin  (администратор)  ·  Streamer / Streamer  (стример)"
info "Логи:  $LOG_DIR/*.log"
info "Остановить всё:  ./stop.sh"
