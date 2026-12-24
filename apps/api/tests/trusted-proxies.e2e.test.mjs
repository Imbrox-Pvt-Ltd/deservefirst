/**
 * apps/api · tests/trusted-proxies.e2e.test.mjs
 * Who a visitor is, with and without a proxy we were told about.
 *
 * Two APIs one after the other, because the setting is read at the start. The
 * peer is this machine in both; only the setting differs.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const SKIP = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;
let api;

const send = (path, { host = '127.0.0.1', method = 'POST', type = 'application/json', headers = {}, body } = {}) =>
  new Promise((resolve, reject) => {
    const call = httpRequest(
      { host: '127.0.0.1', port: api.port, path, method, headers: { host: `${host}:${api.port}`, ...(body ? { 'content-type': type } : {}), ...headers } },
      (answer) => {
        let text = '';
        answer.on('data', (chunk) => (text += chunk));
        answer.on('end', () => resolve({ status: answer.statusCode, headers: answer.headers, text }));
      },
    );
    call.on('error', reject);
    call.end(body);
  });

/** One wrong password each, for an account of its own, so only the address is counted. */
const guess = async (address, number) =>
  (await send('/2026-01/auth/login', {
    headers: { 'x-forwarded-for': address },
    body: JSON.stringify({ email: `guess-${number}@example.test`, password: 'wrong wrong wrong' }),
  })).status;

/** Adds something to a cart, as the proxy or a visitor would say it came. */
const cartCookie = async (headers) => {
  const shop = { host: 'acme-us.localhost', headers };
  const map = await send('/sitemap_product_1.xml', { ...shop, method: 'GET' });
  const product = /<loc>[^<]*(\/products\/[^<\s?]+)<\/loc>/.exec(map.text)[1];
  const page = await send(product, { ...shop, method: 'GET' });
  const variant = /name="id"[^>]*value="([^"]+)"/.exec(page.text)?.[1];
  assert.ok(variant, 'the product page has something to buy');
  const added = await send('/cart/add', { ...shop, type: 'application/x-www-form-urlencoded', body: `id=${variant}&quantity=1` });
  assert.equal(added.status, 303, added.text);
  return String(added.headers['set-cookie']);
};

describe('with no proxy named', { skip: SKIP }, () => {
  before(async () => void (api = await startOwnApi('_proxies', { TRUSTED_PROXIES: '' })));
  after(() => api?.stop());

  test('a caller who writes a new address each time is still counted as one', async () => {
    const answers = [];
    for (let n = 0; n < 14; n += 1) answers.push(await guess(`203.0.113.${n}`, n));
    assert.equal(answers[0], 401);
    assert.equal(answers.at(-1), 429, answers.join());
  });

  test('and cannot say the connection was encrypted', async () => {
    assert.match(await cartCookie({ 'x-forwarded-proto': 'https' }), /^df_request=/);
  });
});

describe('behind a proxy that was named', { skip: SKIP }, () => {
  before(async () => void (api = await startOwnApi('_proxies', { TRUSTED_PROXIES: '127.0.0.1' })));
  after(() => api?.stop());

  test('one address using up its attempts locks nobody else out', async () => {
    const answers = [];
    for (let n = 0; n < 14; n += 1) answers.push(await guess('203.0.113.9', n));
    assert.equal(answers.at(-1), 429, answers.join());
    assert.equal(await guess('203.0.113.10', 20), 401);
    // Written by the visitor, before the proxy added the address it saw.
    assert.equal(await guess('198.51.100.1, 203.0.113.9', 21), 429);
  });

  test('a store’s cookie is Secure when the visitor used HTTPS', async () => {
    for (const proto of ['https', 'HTTPS']) {
      const cookie = await cartCookie({ 'x-forwarded-proto': proto });
      assert.match(cookie, /^__Host-df_request=/);
      assert.match(cookie, /; Secure/);
    }
    assert.match(await cartCookie({ 'x-forwarded-proto': 'http' }), /^df_request=/);
  });
});

test('a mistake in the setting stops the start', { skip: SKIP }, async () => {
  await assert.rejects(startOwnApi('_proxies', { TRUSTED_PROXIES: 'true' }), /TRUSTED_PROXIES has "true"/);
});
