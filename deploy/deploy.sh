#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
node deploy/prepare-env.mjs "$HOME/aarea-backend/.env"
docker compose --env-file .env.local config --quiet
docker compose --env-file .env.local up -d --build --wait --wait-timeout 180
node deploy/install-routing.mjs "$HOME/Caddyfile"
echo 'Congress deployment complete.'
