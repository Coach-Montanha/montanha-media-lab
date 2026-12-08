#!/usr/bin/env bash
# F1: sincroniza o front (única fonte de verdade em public/) para o app Android.
# Uso: bash scripts/sync-studio-front.sh   (rode a partir da raiz do repo)
# Falha se as cópias divergirem após a cópia.
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="public"
DST="app/src/main/assets/studio"
mkdir -p "$DST/css" "$DST/js"
cp "$SRC/index.html" "$SRC/theme.css" "$SRC/manifest.json" "$SRC/favicon.svg" "$SRC/favicon.ico" "$SRC/apple-touch-icon.png" "$SRC/icon-192.png" "$SRC/icon.png" "$DST/"
cp "$SRC"/css/*.css "$DST/css/"
cp "$SRC"/js/*.js "$DST/js/"
diff -r "$SRC/index.html" "$DST/index.html" >/dev/null
diff -r "$SRC/theme.css" "$DST/theme.css" >/dev/null
diff -r "$SRC/css" "$DST/css" >/dev/null
diff -r "$SRC/js" "$DST/js" >/dev/null
echo "OK: front sincronizado — public/ e $DST idênticos (index.html, theme.css, css/, js/)"
