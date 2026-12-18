#!/usr/bin/env bash
# Concatenate the source parts into the single-file app and syntax-check the script.
set -e
cd "$(dirname "$0")"
OUT=betterplot.html
{ cat src/01_head.html; echo '<script>'; cat src/02_core.js src/03_route.js src/04_render.js src/05_app.js src/06_panels.js; echo '</script></body></html>'; } > "$OUT"
ALL="${TMPDIR:-/tmp}/betterplot_all.js"
cat src/02_core.js src/03_route.js src/04_render.js src/05_app.js src/06_panels.js > "$ALL"
if command -v node >/dev/null 2>&1; then node --check "$ALL"; else echo "note: node not found, skipping syntax check"; fi
echo "built $OUT ($(wc -c < "$OUT") bytes)"
