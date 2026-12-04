#!/usr/bin/env bash
# Teste de dado ruim: copia o repositório para uma pasta temporária, troca só o contexto/fintech.json pelo
# testes/estresse/fintech-adulterado.json e roda src/estresseDados.ts lá. O código e o contexto do repo não mudam.
set -euo pipefail
RAIZ="$(cd "$(dirname "$0")/.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
rsync -a --exclude node_modules --exclude .git --exclude resultados "$RAIZ/" "$TMP/"
ln -s "$RAIZ/node_modules" "$TMP/node_modules"
mkdir -p "$TMP/resultados"
[ -f "$RAIZ/resultados/estresse-dados.jsonl" ] && cp "$RAIZ/resultados/estresse-dados.jsonl" "$TMP/resultados/"
cp "$RAIZ/testes/estresse/fintech-adulterado.json" "$TMP/contexto/fintech.json"
(cd "$TMP" && node --env-file-if-exists=.env.local src/estresseDados.ts "$@") || STATUS=$?
cp "$TMP/resultados/estresse-dados.jsonl" "$RAIZ/resultados/estresse-dados.jsonl"
exit "${STATUS:-0}"
