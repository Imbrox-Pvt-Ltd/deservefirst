/**
 * Web · tests/settings-words.test.mjs
 * No settings or account screen carries words outside the catalogue: they stay
 * English for a French reader.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

const ts = createRequire(import.meta.url)('typescript');
const root = new URL('../components/', import.meta.url);
const read = (file) => readFileSync(new URL(file, root), 'utf8');

/** What a developer copies into their own code is the same in every language. */
const CODE = /^(?:\/policies\/|df-webhook-[a-z-]+)$/;

function bareWords(text) {
  const found = [];
  const visit = (node) => {
    const words = ts.isJsxText(node) ? node.text.trim() : '';
    if (/\p{L}{2}/u.test(words) && !CODE.test(words)) found.push(words);
    ts.forEachChild(node, visit);
  };
  visit(ts.createSourceFile('x.tsx', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX));
  return found;
}

test('every word on the settings, account and sign-in screens comes from the catalogue', () => {
  assert.deepEqual(bareWords('<p>No apps are installed.</p>'), ['No apps are installed.']);
  assert.deepEqual(bareWords("<p>{t('apps.installed.none')}</p>"), []);

  const drawn = [...read('StoreSettings.tsx').matchAll(/from '\.\/([A-Z][A-Za-z/]*)'/g)].map(([, name]) => `${name}.tsx`);
  const folders = ['staff', 'account', 'auth'].flatMap((folder) =>
    readdirSync(new URL(folder, root)).filter((name) => name.endsWith('.tsx')).map((name) => `${folder}/${name}`));
  const files = [...drawn, ...folders];
  assert.ok(files.includes('InstalledApps.tsx') && files.length > 20);
  assert.deepEqual(files.flatMap((file) => bareWords(read(file)).map((words) => `${file}: ${words}`)), []);
});
