/**
 * Content · tests/content-permissions.test.mjs
 * Which permission each blog and page route asks for.
 *
 * Read from the routes themselves, so a route added later is held to the rule
 * without anybody adding it here: a write is never open to somebody who may
 * only read, and deciding what readers see is always its own permission.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { contentController } from '../../../../dist/modules/content/api/content.controller.js';

const { routes } = contentController({});
const mine = routes.filter(({ path }) => /^\/(pages|blogs|blog_posts)(\/|$)/.test(path));
const types = routes.filter(({ path }) => /^\/(metaobjects|metaobject-definitions)(\/|$)/.test(path));

/** A link to what the asker can already read here. It changes nothing. */
const READS_BY_POST = ['/pages/:id/preview-link', '/blog_posts/:id/preview-link'];

test('every write to a page, a post or a blog needs more than the right to read', () => {
  const writes = mine.filter(({ method, path }) => method !== 'GET' && !READS_BY_POST.includes(path));
  assert.ok(writes.length > 20, `found only ${writes.length} writes`);
  for (const { method, path, permission } of writes) {
    assert.ok(['content.manage', 'content.publish'].includes(permission), `${method} ${path}: ${permission}`);
  }
});

test('a page is published and scheduled by whoever may publish', () => {
  for (const path of ['/pages/:id/status', '/pages/:id/schedule']) {
    assert.equal(mine.find((route) => route.path === path).permission, 'content.publish', path);
  }
});

test('an entry is written by an author, and its type by whoever may define types', () => {
  // A preview link writes nothing: it shows an entry to who can read it already.
  const writes = types.filter(({ method, path }) => method !== 'GET' && !path.endsWith('/preview-link'));
  assert.ok(writes.length >= 6, `found only ${writes.length} writes`);
  for (const { method, path, permission } of writes) {
    const wanted = path.startsWith('/metaobject-definitions') ? ['content.definitions.manage'] : ['content.manage', 'content.publish'];
    assert.ok(wanted.includes(permission), `${method} ${path}: ${permission}`);
  }
});
