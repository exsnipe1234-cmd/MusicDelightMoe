#!/usr/bin/env sh
set -eu
cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  echo "Dependencies are missing. Run: npm ci" >&2
  exit 1
fi

if [ ! -f .env.local ]; then
  echo "Missing .env.local. Copy .env.example and fill in the Supabase values." >&2
  exit 1
fi

# Invoke Next directly so Windows PowerShell execution policy cannot block npm.ps1.
exec node ./node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3000
# pandacode-preview: http://127.0.0.1:3000
