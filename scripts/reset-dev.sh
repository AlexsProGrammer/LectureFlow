#!/usr/bin/env bash
# Deletes all local development data and starts empty services.
# Usage: scripts/reset-dev.sh [--yes]
set -euo pipefail
cd "$(dirname "$0")/.."

if [[ "${NODE_ENV:-}" == "production" ]] || grep -qsE "^[[:space:]]*NODE_ENV=[\"']?production" .env; then
  echo "[reset-dev] NODE_ENV is production (environment or .env). Refusing." >&2
  exit 1
fi

compose=(docker compose -f docker-compose.dev.yml)

echo "[reset-dev] This permanently deletes:"
echo "  - the development database (volume lectureflow-dev_pgdata)"
echo "  - the development Redis data (volume lectureflow-dev_redisdata)"
echo "  - all files in backend/uploads/"
if [[ "${1:-}" != "--yes" ]]; then
  read -r -p "Continue? [y/N] " answer
  [[ "$answer" == [yY] ]] || { echo "[reset-dev] Aborted."; exit 1; }
fi

"${compose[@]}" down -v
find backend/uploads -mindepth 1 ! -name .gitkeep -delete
"${compose[@]}" up -d --wait

echo "[reset-dev] Done. The schema is created when the backend starts (pnpm dev)."
