#!/usr/bin/env bash
# =============================================================================
# StreamPanel — остановка всех сервисов.
# =============================================================================
set -uo pipefail

GREEN='\033[0;32m'; NC='\033[0m'
info() { echo -e "${GREEN}[stream-panel]${NC} $1"; }

info "Останавливаю api-gateway (порт 3000)..."
lsof -ti:3000 2>/dev/null | xargs kill 2>/dev/null || true

info "Останавливаю frontend (порт 5173)..."
lsof -ti:5173 2>/dev/null | xargs kill 2>/dev/null || true

info "Останавливаю stream-worker..."
pkill -f "services/stream-worker" 2>/dev/null || true

sleep 1
info "Готово. PostgreSQL и Redis (brew services) остаются запущенными — это нормально."
