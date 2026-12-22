/**
 * Web · tests/create-menu.test.mjs
 * The Add menu offers what exists, in the reader's language, and nothing else.
 *
 * The reference admin pins a global create affordance above Settings; this one
 * did not have it, which was the last structural gap in the rail. The risk in
 * building it is not that it looks wrong — it is that a create menu is the
 * easiest place in a product to offer something that cannot be created, which
 * is the shape of B11-003 (a Policy entity declared and served by nothing) and
 * of the `Add app` row in this very footer that still navigates to `/`.
 *
 * So what is pinned here is not the markup. It is that every row in the menu
 * resolves to a route that exists ON DISK, and says its words in both
 * catalogues. A screenshot cannot show either.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { CREATE_FORMS } from '../lib/create-forms.ts';

const webRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const kinds = Object.entries(CREATE_FORMS);

test('every creatable kind declares a key, a permission and a create path', () => {
  assert.ok(kinds.length >= 12, `expected the full create table, got ${kinds.length}`);
  for (const [kind, spec] of kinds) {
    assert.ok(spec.labelKey, `${kind} has no labelKey`);
    assert.ok(spec.permission, `${kind} has no permission`);
    assert.equal(typeof spec.newPath, 'function', `${kind} has no newPath`);
  }
});

test('every Add row says its words in both catalogues', () => {
  for (const [kind, spec] of kinds) {
    assert.ok(Object.hasOwn(EN, spec.labelKey), `${kind}: ${spec.labelKey} absent from en`);
    assert.ok(Object.hasOwn(FR, spec.labelKey), `${kind}: ${spec.labelKey} absent from fr`);
  }
});

/**
 * The load-bearing one. A row whose route does not exist is a menu entry that
 * 404s, and nothing else in the suite would notice — the path is built from the
 * URL grammar, so it is always a plausible-looking string.
 */
test('every Add row resolves to a route that exists on disk', () => {
  for (const [kind, spec] of kinds) {
    const path = spec.newPath('any-handle');
    const route = path.replace('/store/any-handle/', '');
    const dir = join(webRoot, 'app', 'store', '[handle]', route);
    assert.ok(
      existsSync(join(dir, 'page.tsx')),
      `${kind}: Add offers ${path}, but no page exists at app/store/[handle]/${route}`,
    );
  }
});

test('no two kinds claim the same create route', () => {
  const seen = new Map();
  for (const [kind, spec] of kinds) {
    const path = spec.newPath('h');
    assert.ok(!seen.has(path), `${kind} and ${seen.get(path)} both create at ${path}`);
    seen.set(path, kind);
  }
});

/**
 * The paths must come from the URL grammar, not be rebuilt here. This file used
 * its own `store()` helper and hand-wrote all 24 of its list and detail paths,
 * which is a second copy of the grammar that nothing could check against the
 * first.
 */
test('create paths are built from the URL grammar, not by hand', async () => {
  const source = await import('node:fs').then((fs) =>
    fs.readFileSync(join(webRoot, 'lib', 'create-forms.ts'), 'utf8'),
  );
  assert.ok(
    !/\$\{store\(/.test(source),
    'create-forms.ts builds a path itself — use storePaths from @deservefirst/contracts',
  );
  assert.ok(source.includes('storePaths.'), 'create-forms.ts should read the URL grammar');
});
