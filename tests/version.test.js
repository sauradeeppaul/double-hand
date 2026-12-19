import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? walk(full) : full.endsWith('.js') ? [full] : [];
  });
}

test('every module import and index.html asset share one cache-busting version (run `npm run stamp`)', () => {
  const html = readFileSync(join(ROOT, 'index.html'), 'utf8');
  const mainMatch = html.match(/\.\/src\/main\.js\?v=([^"']+)/);
  assert.ok(mainMatch, 'index.html must load ./src/main.js?v=<version>');
  const version = mainMatch[1];
  assert.match(html, new RegExp(`\\./styles/main\\.css\\?v=${version}`));

  for (const file of walk(join(ROOT, 'src'))) {
    const src = readFileSync(file, 'utf8');
    for (const m of src.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
      assert.ok(
        m[1].endsWith(`.js?v=${version}`),
        `${file.replace(ROOT, '')}: import "${m[1]}" is missing ?v=${version} (run \`npm run stamp\`)`
      );
    }
  }
});
