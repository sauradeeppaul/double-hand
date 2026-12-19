#!/usr/bin/env node
// Stamps a cache-busting version (?v=XXXX) onto every relative ES module import in src/
// and onto the main.js / main.css references in index.html.
//
// GitHub Pages serves files with a ~10 minute browser cache. Without a version query, a phone
// can load a fresh index.html / controller.js alongside a stale cached renderer.js from the
// previous release, which silently breaks the game. Run `npm run stamp` before every push.
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const version = process.argv[2] || Date.now().toString(36);

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.js') ? [full] : [];
  });
}

const IMPORT_RE = /(from\s+['"])(\.{1,2}\/[^'"?]+\.js)(\?v=[^'"]*)?(['"])/g;

for (const file of walk(join(ROOT, 'src'))) {
  const src = readFileSync(file, 'utf8');
  const out = src.replace(IMPORT_RE, (_, pre, path, _old, post) => `${pre}${path}?v=${version}${post}`);
  if (out !== src) writeFileSync(file, out);
}

const htmlPath = join(ROOT, 'index.html');
const html = readFileSync(htmlPath, 'utf8')
  .replace(/(\.\/src\/main\.js)(\?v=[^"']*)?/g, `$1?v=${version}`)
  .replace(/(\.\/styles\/main\.css)(\?v=[^"']*)?/g, `$1?v=${version}`);
writeFileSync(htmlPath, html);

console.log(`Stamped asset version: ${version}`);
