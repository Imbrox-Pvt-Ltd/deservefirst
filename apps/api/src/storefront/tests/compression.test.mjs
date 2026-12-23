/**
 * Storefront · tests/compression.test.mjs
 * Smaller answers that say the same bytes, for everybody or for nobody.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';

import { ResponseEncoder, acceptedEncodings, joinPage, squeezePage } from '../../../dist/storefront/api/index.js';
import { MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const nonceOf = () => randomUUID().replace(/-/g, '');
const page = (nonce) =>
  Array.from({ length: 40 }, (_, i) => `<script nonce="${nonce}">run(${i})</script><p>café 日本 ${i} ${randomWords(i)}</p>`).join('\n') + `<b nonce="${nonce}">`;
const randomWords = (seed) => Array.from({ length: 12 }, (_, i) => ((seed * 7 + i * 13) % 97).toString(36)).join(' ');
const html = (body, more = {}) => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8', ...more }, body, cacheKey: null });
const ask = { acceptEncoding: 'gzip, deflate, br, zstd', personal: false };

test('a kept page is the same bytes with every nonce', async () => {
  const marker = `df-nonce-${randomUUID()}`;
  const kept = await squeezePage(page(marker), marker, 32);
  assert.equal(kept.parts.length, 42);
  for (let i = 0; i < 50; i += 1) {
    const nonce = nonceOf();
    const joined = joinPage(kept, nonce, page(nonce));
    assert.equal(gunzipSync(joined).toString(), page(nonce));
    assert.ok(joined.length < page(nonce).length);
  }
  assert.equal(joinPage(kept, 'short', page('short')), null, 'a nonce of another length is not forced in');
});

test('a page past one window, and one with nonces touching, still reads back', async () => {
  for (const make of [
    (n) => `${n}${n}${randomBytes(40_000).toString('hex')}`.concat('x'.repeat(10)),
    (n) => `${'<i>'.repeat(30_000)}${n}${'<i>'.repeat(30_000)}${n}`,
  ]) {
    const marker = 'M'.repeat(45);
    const body = make(marker);
    const nonce = nonceOf();
    const final = body.split(marker).join(nonce);
    assert.equal(gunzipSync(joinPage(await squeezePage(body, marker, 32), nonce, final)).toString(), final);
  }
});

test('the client decides, and refusing means refusing', () => {
  assert.deepEqual(acceptedEncodings('gzip, br'), ['br', 'gzip']);
  assert.deepEqual(acceptedEncodings('br;q=0.1, gzip;q=0.9'), ['gzip', 'br']);
  assert.deepEqual(acceptedEncodings('br;q=0, *'), ['gzip']);
  for (const none of [null, '', 'identity', 'gzip;q=0', 'deflate']) assert.deepEqual(acceptedEncodings(none), []);
});

test('text is compressed, says so, and varies; the rest is left alone', async () => {
  const encoder = new ResponseEncoder();
  const css = { ...html('a{color:red}'.repeat(500)), headers: { 'content-type': 'text/css', etag: '"x"', vary: 'Origin' } };
  const br = await encoder.encode(css, ask);
  assert.equal(br.headers['content-encoding'], 'br');
  assert.equal(br.headers.vary, 'Origin, Accept-Encoding');
  assert.equal(br.headers.etag, 'W/"x"');
  assert.equal(brotliDecompressSync(br.body).toString(), css.body);
  assert.equal((await encoder.encode(css, ask)).body, br.body, 'and once is enough');

  const plain = await encoder.encode(css, { ...ask, acceptEncoding: null });
  assert.equal(plain.body, css.body);
  assert.match(plain.headers.vary, /Accept-Encoding/, 'or a cache would hand the small one to everybody');

  const font = { ...css, headers: { 'content-type': 'font/woff2' }, body: Buffer.alloc(5000) };
  assert.equal(await encoder.encode(font, ask), font);
  assert.equal((await encoder.encode({ ...css, body: 'a' }, ask)).headers['content-encoding'], undefined);
  assert.equal((await encoder.encode({ ...css, headers: { ...css.headers, 'content-encoding': 'gzip' } }, ask)).body, css.body);
  for (const type of ['application/atom+xml; charset=utf-8', 'application/json', 'text/javascript', 'image/svg+xml']) {
    assert.ok((await encoder.encode({ ...css, headers: { 'content-type': type } }, ask)).headers['content-encoding'], type);
  }
});

test('a page that knows its visitor is never compressed', async () => {
  const encoder = new ResponseEncoder();
  const body = page('n'.repeat(32));
  const sent = async (response, request = ask) => (await encoder.encode(response, request)).headers['content-encoding'];
  assert.equal(await sent(html(body)), 'br');
  assert.equal(await sent(html(body), { ...ask, personal: true }), undefined);
  assert.equal(await sent(html(body, { 'cache-control': 'private, no-store' })), undefined);
  assert.equal(await sent(html(body, { 'cache-control': 'no-store' })), undefined);
  // The empty-basket page is kept for everybody, though it tells other caches otherwise.
  const kept = { ...html(body, { 'cache-control': 'private, no-store' }), squeezed: await squeezePage(body, null, 0) };
  assert.equal(await sent(kept), 'gzip');
  assert.equal(await sent(kept, { ...ask, personal: true }), undefined);
});

test('what is kept compressed counts towards the ceiling', async () => {
  const cache = new MemoryPageCache();
  const squeezed = await squeezePage(page('n'), null, 0);
  const entry = { status: 200, headers: {}, body: page('n'), squeezed, noncePlaceholder: null, expiresAt: Date.now() + 9e4 };
  await cache.set('k', entry);
  assert.equal(cache.stats().bytes, entry.body.length + squeezed.parts[0].length);
  await cache.set('k', entry);
  assert.equal(cache.stats().bytes, entry.body.length + squeezed.parts[0].length);
});
