#!/bin/sh
# tools/editor.sh: bundle ide/editor.mjs with CodeMirror into ide/editor.js, and ide/vi.mjs with its vi keys into ide/vi.js. Both are
# checked in. Needs node and npm.
set -e
D=$(cd "$(dirname "$0")/../ide" && pwd); W=$(mktemp -d)
cat > "$W/package.json" <<'J'
{ "private": true, "dependencies": { "@codemirror/view": "6", "@codemirror/state": "6", "@codemirror/commands": "6", "@codemirror/autocomplete": "6",
  "@codemirror/language": "6", "@codemirror/search": "6", "@codemirror/lint": "6", "@codemirror/lang-cpp": "6", "@codemirror/legacy-modes": "6", "@lezer/highlight": "1",
  "@replit/codemirror-vim": "6", "esbuild": "*" } }
J
cp "$D/editor.mjs" "$D/vi.mjs" "$W"
cat > "$W/bundle.mjs" <<'J'
import { build } from 'esbuild';
import { readFileSync } from 'fs';
const how = { bundle: true, minify: true, format: 'iife', legalComments: 'none' };
await build({ ...how, entryPoints: ['editor.mjs'], globalName: 'V32EDITOR', outfile: 'editor.js' });
// what vi.js imports from CodeMirror comes from editor.js: V32EDITOR.parts has to hold each name
const names = {}, parts = readFileSync('editor.mjs', 'utf8').split('export const parts')[1];
for (const m of parts.matchAll(/(\w+): \{([^}]*)\}/g)) names[m[1]] = m[2].split(',').map(s => s.trim()).filter(Boolean);
await build({ ...how, entryPoints: ['vi.mjs'], globalName: 'V32VI', outfile: 'vi.js', plugins: [{ name: 'shared', setup(b) {
  b.onResolve({ filter: /^@codemirror\// }, a => ({ path: a.path.split('/')[1], namespace: 'shared' }));
  b.onLoad({ filter: /.*/, namespace: 'shared' }, a => ({ contents: names[a.path].map(n => `export const ${n} = V32EDITOR.parts.${a.path}.${n};`).join('\n') }));
} }] });
J
( cd "$W" && npm install --silent && node bundle.mjs )
{ echo '/*! CodeMirror 6 (codemirror.net) and Lezer, bundled by tools/editor.sh.'
  cat "$W/node_modules/@codemirror/view/LICENSE"; echo '*/'; cat "$W/editor.js"; } > "$D/editor.js"
{ echo '/*! The vi keys: @replit/codemirror-vim, bundled by tools/editor.sh.'
  cat "$W/node_modules/@replit/codemirror-vim/LICENSE"; echo '*/'; cat "$W/vi.js"; } > "$D/vi.js"
rm -rf "$W"; ls -l "$D/editor.js" "$D/vi.js"
