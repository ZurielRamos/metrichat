#!/usr/bin/env bash
# Levanta el tunnel de Cloudflare (dev.metri.chat -> localhost:3055).
# Requiere `cloudflared` y CLOUDFLARE_TUNNEL_CREDENTIALS en backend/.env.
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v cloudflared >/dev/null; then
  echo "Falta cloudflared. Instálalo con: brew install cloudflared" >&2
  exit 1
fi

CREDS="${CLOUDFLARE_TUNNEL_CREDENTIALS:-}"
if [ -z "$CREDS" ] && [ -f .env ]; then
  CREDS="$(grep -E '^CLOUDFLARE_TUNNEL_CREDENTIALS=' .env | head -1 | cut -d= -f2- | sed -E "s/^['\"]//; s/['\"]$//")"
fi
if [ -z "$CREDS" ]; then
  echo "Falta CLOUDFLARE_TUNNEL_CREDENTIALS en backend/.env (pídela al equipo)." >&2
  exit 1
fi

exec cloudflared tunnel --config cloudflared/config.yml run --credentials-contents "$CREDS"
