#!/usr/bin/env bash
# ESLint contra a linha de base (mesma filosofia do typecheck): a meta nao e
# zerar os erros herdados, e nao aumentar. Conta os ERROS de `eslint src` e
# falha se passar de scripts/eslint-baseline.txt. Se cair, avisa para baixar.
#
# A linha de base vale para o ambiente do CI (bun install --frozen-lockfile,
# ESLint do lockfile). Um node_modules instalado de outro jeito pode ter outra
# versao do ESLint e contar diferente: confira sempre pelo resultado do CI.
set -uo pipefail
cd "$(dirname "$0")/.." || exit 1

BASE_FILE="scripts/eslint-baseline.txt"
BASE="$(tr -dc '0-9' < "$BASE_FILE")"
SAIDA_JSON="$(mktemp)"
trap 'rm -f "$SAIDA_JSON"' EXIT
npx eslint src --format json -o "$SAIDA_JSON" >/dev/null 2>&1 || true

contar='const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
console.log(d.reduce((s, f) => s + f.errorCount, 0));'
listar='const d = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
d.filter((f) => f.errorCount).sort((a, b) => b.errorCount - a.errorCount).slice(0, 30)
 .forEach((f) => console.log("  " + f.errorCount + "  " + f.filePath.replace(process.cwd() + "/", "")));'

ATUAL="$(node -e "$contar" "$SAIDA_JSON")"
if ! [[ "$ATUAL" =~ ^[0-9]+$ ]]; then
  echo "FALHA: nao foi possivel contar os erros do ESLint."
  exit 1
fi

echo "ESLint: ${ATUAL} erros (linha de base: ${BASE})"
if [ "$ATUAL" -gt "$BASE" ]; then
  echo "FALHA: o numero de erros de ESLint aumentou. Arquivos com mais erros:"
  node -e "$listar" "$SAIDA_JSON"
  exit 1
fi
if [ "$ATUAL" -lt "$BASE" ]; then
  echo "Os erros cairam: atualize ${BASE_FILE} para ${ATUAL}."
fi
