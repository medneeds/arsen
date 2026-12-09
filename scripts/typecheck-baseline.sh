#!/usr/bin/env bash
# Typecheck contra a linha de base registrada (ARS-20).
#
# A meta do projeto nao e zerar os erros de tipo — e nao aumentar. Este script
# conta os diagnosticos de `tsc --noEmit -p tsconfig.app.json` (o -p e
# obrigatorio: sem ele o tsc nao checa nada) e falha se passar da linha de
# base em scripts/typecheck-baseline.txt. Se cair, avisa para baixar a base.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

BASE_FILE="scripts/typecheck-baseline.txt"
BASE="$(tr -dc '0-9' < "$BASE_FILE")"
SAIDA="$(npx tsc --noEmit -p tsconfig.app.json 2>&1)"
ATUAL="$(printf '%s\n' "$SAIDA" | grep -c 'error TS' || true)"

echo "Typecheck: ${ATUAL} diagnosticos (linha de base: ${BASE})"
if [ "$ATUAL" -gt "$BASE" ]; then
  echo "FALHA: o numero de erros de tipo aumentou. Diagnosticos:"
  printf '%s\n' "$SAIDA" | grep 'error TS'
  exit 1
fi
if [ "$ATUAL" -lt "$BASE" ]; then
  echo "Os erros cairam: atualize ${BASE_FILE} para ${ATUAL}."
fi
