#!/usr/bin/env bash
set -eu
cd /opt/stock-options
: "${UPSTOX_ANALYTICS_TOKEN:?Set the read-only market data credential}"
export UPSTOX_ACCESS_TOKEN="$UPSTOX_ANALYTICS_TOKEN"
export OPTIONS_DIR="$PWD/OPTIONS"
export PATH="$PWD/.venv/bin:$PATH"
case "$1" in
  api) cd web/server && NODE_OPTIONS="${NODE_OPTIONS:---max-old-space-size=320}" exec node index.js ;;
  research) cd web/python_service && exec python -m uvicorn app:app --host 127.0.0.1 --port 8000 ;;
  recorder) cd OPTIONS && exec python recorder.py ;;
  runner) cd OPTIONS && exec python runner.py --ignore-market-hours ;;
  *) exit 2 ;;
esac
