#!/usr/bin/env bash
# Inicia o OpenCode como IA do Caderno de foco (Linux / macOS).
# Uso:  ./iniciar-ia.sh sua-senha https://seu-projeto.web.app
set -euo pipefail
SENHA="${1:?Informe a senha como primeiro argumento}"
SITE="${2:-}"
PORTA="${PORTA:-4096}"
cd "$(dirname "$0")"   # esta pasta tem o opencode.json que nega todas as ferramentas

if command -v opencode >/dev/null 2>&1; then
  EXE=opencode
elif command -v opencode-cli >/dev/null 2>&1; then
  EXE=opencode-cli
else
  echo "OpenCode não encontrado. Instale com: npm install -g opencode-ai" >&2
  exit 1
fi

CORS=(--cors http://localhost:5173 --cors http://127.0.0.1:5173)
[ -n "$SITE" ] && CORS+=(--cors "$SITE")
echo "IA do Caderno de foco em http://127.0.0.1:$PORTA (Ctrl+C para parar)"
OPENCODE_SERVER_PASSWORD="$SENHA" exec "$EXE" serve --hostname 127.0.0.1 --port "$PORTA" "${CORS[@]}"
