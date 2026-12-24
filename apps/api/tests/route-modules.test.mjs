/**
 * apps/api · tests/route-modules.test.mjs
 * A route says which module it belongs to, and what is not known is closed.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { askedAddress, namesAnotherHost } from '../dist/core/http/asked-address.js';
import { assertRouteIsNamed, isAdminApi, modulesBehind } from '../dist/core/http/route-modules.js';

test('a route that names no module does not start', () => {
  assert.throws(() => assertRouteIsNamed('/v/partners/:partnerId/new', 'v'), /does not say which module/);
  assert.throws(() => assertRouteIsNamed('/elsewhere', 'v'), /does not say/);
  assert.throws(() => assertRouteIsNamed('/v/toString', 'v'), /does not say/);
  assertRouteIsNamed('/v/blogs/:id', 'v', { asks: 'content' });
  assertRouteIsNamed('/v/auth/new', 'v');
  assert.deepEqual(modulesBehind('/v/functions/points', 'v'), ['functions']);
});

test('what no rule knows is the admin API', () => {
  assert.deepEqual([null, '/new', '/v/x'].map(isAdminApi), [true, true, true]);
  assert.deepEqual(['/health', '/files/:storeId/*'].map(isAdminApi), [false, false]);
});

test('a whole address may not name another host than the header', () => {
  const other = (url, host = 'admin.test') => namesAnotherHost({ url, headers: { host } });
  for (const url of ['/a', '//evil.test/a', '*', 'http://admin.test/a', 'http://ADMIN.test:80/a']) assert.equal(other(url), false, url);
  assert.equal(other('https://admin.test/a', 'admin.test:443'), false);
  for (const url of ['http://evil.test/a', 'http://admin.test:81/a', 'ftp://admin.test/a', 'http://', 'a']) assert.equal(other(url), true, url);
  assert.equal(namesAnotherHost({ url: 'http://admin.test/a', headers: {} }), true);
  assert.equal(askedAddress({ url: '//evil.test/a', headers: {} }).host, 'internal');
});
