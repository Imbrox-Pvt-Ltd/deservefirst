/**
 * Web · tests/no-example-address.test.mjs
 * No screen shows an address out of the source: they are examples, and lead
 * nowhere. The configured ones come from `storeAddress` and `publicContact`.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

const web = fileURLToPath(new URL('../', import.meta.url));

test('screens take addresses from the settings', () => {
  const files = globSync('{app,components,lib}/**/*.{ts,tsx}', { cwd: web });
  assert.ok(files.length > 200);
  const showing = files.filter((file) => /branding\.(domains|supportEmail)|\.example\.test/.test(readFileSync(web + file, 'utf8')));
  assert.deepEqual(showing, []);
});
