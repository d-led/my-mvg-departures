#!/bin/bash
# Deploy the Cloudflare Worker CORS proxy (workers/cors-proxy).
#
# Works from any directory. Requires an authenticated Cloudflare CLI (`cf`):
# run `cf auth login` once. `ALLOWED_ORIGINS` and `ROUTES` live in
# workers/cors-proxy/cloudflare.config.ts.
#
# Usage:
#   ./scripts/deploy-cors-proxy.sh            # test and deploy
#   ./scripts/deploy-cors-proxy.sh --dry-run  # test and build without publishing

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
WORKER_DIR="$PROJECT_ROOT/workers/cors-proxy"

DRY_RUN=0
if [ "${1:-}" = "--dry-run" ]; then
  DRY_RUN=1
fi

cd "$WORKER_DIR"

echo "=========================================="
echo "CORS proxy deployment ($(basename "$WORKER_DIR"))"
echo "=========================================="

if ! command -v cf >/dev/null 2>&1; then
  echo "✗ Cloudflare CLI (cf) not found: https://developers.cloudflare.com/cf/"
  exit 1
fi

if ! cf auth whoami >/dev/null 2>&1; then
  echo "✗ cf is not logged in. Run: cf auth login"
  exit 1
fi

if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then
  echo "Installing worker dependencies..."
  npm ci --no-audit --no-fund
fi

echo "Running worker tests..."
npm test

if [ "$DRY_RUN" = "1" ]; then
  echo "Dry run: building without publishing..."
  npx cf deploy --dry-run
  echo "✓ Dry run complete"
  exit 0
fi

echo "Deploying to Cloudflare..."
npx cf deploy
echo "✓ CORS proxy deployed"
