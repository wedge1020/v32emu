#!/bin/sh
# tools/editor.sh: bundle ide/editor.mjs with CodeMirror into ide/editor.js, which is checked in. Needs node and npm.
set -e
D=$(cd "$(dirname "$0")/../ide" && pwd); W=$(mktemp -d)
cat > "$W/package.json" <<'J'
{ "private": true, "dependencies": { "@codemirror/view": "6", "@codemirror/state": "6", "@codemirror/commands": "6", "@codemirror/autocomplete": "6",
  "@codemirror/language": "6", "@codemirror/search": "6", "@codemirror/lint": "6", "@codemirror/lang-cpp": "6", "@codemirror/legacy-modes": "6", "@lezer/highlight": "1", "esbuild": "*" } }
J
cp "$D/editor.mjs" "$W"
( cd "$W" && npm install --silent && npx esbuild editor.mjs --bundle --minify --format=iife --global-name=V32EDITOR --legal-comments=none --outfile=editor.js )
{ echo '/*! CodeMirror 6 (codemirror.net) and Lezer, bundled by tools/editor.sh.'
  cat "$W/node_modules/@codemirror/view/LICENSE"; echo '*/'; cat "$W/editor.js"; } > "$D/editor.js"
rm -rf "$W"; ls -l "$D/editor.js"
