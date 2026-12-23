/**
 * Storefront · tests/redirect-spelling.test.mjs
 * One spelling per address, and a chain that stops where a page is live
 * (**QB-S7**, **QB-S8**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  compileRedirects, isSafeRedirectTarget, normaliseRedirectPath, normaliseRedirectTarget, redirectFor, redirectPathSpellings,
  redirectsFoundBy,
} from '../../../dist/storefront/domain/index.js';
import { RedirectService } from '../../../dist/storefront/application/index.js';

const none = async () => false;
const tableOf = (...pairs) => compileRedirects(pairs.map(([from, to]) => ({ from, to }))).table;
/** What the request line carries for an address somebody typed. */
const requested = (path) => new URL(path, 'https://shop.test').pathname;

test('an address with accents, spaces or another script is found when asked for', async () => {
  for (const typed of ['/été', '/a b', '/Été/À Propos', '/日本語', '/عربي', '/50% off', '/e\u0301te\u0301', '/x%2Fy']) {
    const table = tableOf([typed, '/pages/about']);
    assert.equal(await redirectFor(table, requested(typed), '', none), '/pages/about', typed);
    // Whichever spelling was typed or pasted, and saved before this rule.
    assert.equal(await redirectFor(tableOf([requested(typed), '/pages/about']), requested(typed), '', none), '/pages/about', typed);
  }
});

test('the spelling is stable, readable, and never changes what an address means', () => {
  assert.equal(normaliseRedirectPath('/%C3%A9t%C3%A9'), '/été');
  assert.equal(normaliseRedirectPath('/A%20B/'), '/a b');
  for (const path of ['/x%2Fy', '/x%3Fy', '/x%23y', '/x%25y', '/x%5Cy', '/x%0d%0ay', '/50% off', '/%ff', '/%c3%a9']) {
    const once = normaliseRedirectPath(path);
    assert.equal(normaliseRedirectPath(once), once, path);
    assert.doesNotMatch(once, /[\\\r\n]/, path);
  }
  assert.notEqual(normaliseRedirectPath('/x%2Fy'), normaliseRedirectPath('/x/y'));
  assert.ok(redirectPathSpellings('/été').includes('/%C3%A9t%C3%A9'));
  assert.ok(redirectPathSpellings('/été').includes('/%c3%a9t%c3%a9'));
});

test('a target is sent in plain ASCII, with the space a merchant typed', async () => {
  const to = normaliseRedirectTarget('/Été/a b?q=é#ça');
  assert.ok(isSafeRedirectTarget(to));
  assert.equal(await redirectFor(tableOf(['/old', to]), '/old', '', none), '/%C3%89t%C3%A9/a%20b?q=%C3%A9#%C3%A7a');
  assert.equal(isSafeRedirectTarget(normaliseRedirectTarget('/a\r\nSet-Cookie: x')), false);
  assert.equal(isSafeRedirectTarget(normaliseRedirectTarget('/ /evil.test')), true, 'a path, because it is encoded');
  assert.equal(normaliseRedirectTarget('//evil.test'), '//evil.test');
  assert.equal(isSafeRedirectTarget('//evil.test'), false);
});

test('a chain stops at a page that is live', async () => {
  const table = tableOf(['/old-about', '/blogs/news'], ['/blogs/news', '/pages/x'], ['/a', '/b'], ['/b', '/a']);
  const asked = [];
  const live = (...paths) => async (path) => (asked.push(path), paths.includes(path));
  assert.equal(await redirectFor(table, '/old-about', '', live('/blogs/news')), '/blogs/news');
  assert.equal(await redirectFor(table, '/old-about', '', live()), '/pages/x', 'and goes on once it is gone');
  assert.equal(await redirectFor(table, '/a', '', live('/b')), '/b');
  assert.equal(await redirectFor(table, '/a', '', live()), null, 'a circle with nothing live is still a 404');
  asked.length = 0;
  await redirectFor(tableOf(['/one', '/two']), '/one', '', live());
  assert.deepEqual(asked, [], 'a single rule asks nothing');
});

test('the service refuses the same source in another spelling and reports the page a visitor reaches', async () => {
  const rows = [{ id: '1', from: '/été', to: '/blogs/news', bySystem: false }, { id: '2', from: '/blogs/news', to: '/pages/gone', bySystem: false }];
  const store = {
    findByPath: async (path) => rows.find((row) => row.from === normaliseRedirectPath(path)) ?? null,
    list: async () => rows,
    create: async (from, to) => ({ id: '3', from, to, bySystem: false }),
  };
  const lookup = (blog) => ({
    productByHandle: async () => null, collectionByHandle: async () => null, pageByHandle: async () => null,
    blogByHandle: async () => blog, articleByHandle: async () => null,
  });
  const service = new RedirectService(store, undefined, lookup({ id: 'b' }));
  await assert.rejects(service.create({ from: '/%C3%A9t%C3%A9', to: '/x' }), { reason: 'redirect.rule.sourceTaken' });
  assert.equal((await service.create({ from: '/A%20B', to: '/c d' })).from, '/a b');
  assert.deepEqual((await service.stale()).map((row) => row.id), ['2'], 'the first ends at the live blog');
  assert.deepEqual((await new RedirectService(store, undefined, lookup(null)).stale()).map((row) => row.id), ['1', '2']);
});

test('reading only the rules a request meets answers as reading them all does', async () => {
  // Each as it may be stored: written by today's rule, or typed before there was one.
  const stored = ['/a', '/b', '/c', '/été', '/%c3%a9t%c3%a9', '/%C3%A9t%C3%A9', '/e\u0301te\u0301', '/été à b', '/été%20à%20b', '/50% off', '/50%25 off', '/日本 語', '/%e6%97%a5%e6%9c%ac %e8%aa%9e', '/%E6%97%A5%E6%9C%AC%20%E8%AA%9E'];
  const targets = [...stored, 'https://shop.test/a', 'https://partner.test/x', '//evil.test', '/page', '/page?x=1'];
  let seed = 7;
  const pick = (from) => from[(seed = (seed * 48271) % 2147483647) % from.length];
  let led = 0;
  for (let round = 0; round < 3000; round += 1) {
    const rules = Array.from({ length: 1 + (round % 7) }, () => ({ from: pick(stored), to: pick(targets) }));
    const { table } = compileRedirects(rules, ['shop.test']);
    const asked = [];
    const some = redirectsFoundBy(async (paths) => { asked.push(...paths); return rules.filter(({ from }) => paths.includes(from)); }, ['shop.test']);
    const isLive = async (path) => path === '/c' && round % 2 === 0;
    const path = requested(pick(stored));
    const wanted = await table.follow(path, isLive);
    assert.equal(await some.follow(path, isLive), wanted, `${path} ${JSON.stringify(rules)}`);
    assert.equal(new Set(asked).size, asked.length, 'nothing is asked twice');
    if (wanted !== null) led += 1;
  }
  assert.ok(led > 500, `only ${led} led anywhere`);
});
