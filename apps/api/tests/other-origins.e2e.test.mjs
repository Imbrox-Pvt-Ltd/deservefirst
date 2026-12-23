/**
 * apps/api · tests/other-origins.e2e.test.mjs
 * What a page on another website, a store's theme included, cannot do here.
 *
 * The requests carry what a browser would send from that page. The session
 * cookie is among them, because a store under the same parent domain is the
 * same site and `SameSite=Lax` lets it through.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { request as httpRequest } from 'node:http';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const V = '2026-01';
const ADMIN = 'https://admin.shops.test';
const SHOP = 'https://acme-us.stores.shops.test';
const FORM = 'application/x-www-form-urlencoded';
const SKIP = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;

describe('requests from other origins', { skip: SKIP }, () => {
  let api;
  let cookie;

  const send = (path, body, headers = {}, method = 'POST') =>
    fetch(`${api.url}/${V}${path}`, {
      method,
      headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), ...headers },
      body: typeof body === 'object' ? JSON.stringify(body) : body,
    });
  const session = async () =>
    (await (await fetch(`${api.url}/${V}/auth/session`, { headers: { cookie } })).json()).data;

  before(async () => {
    api = await startOwnApi('origins', { WEB_PUBLIC_URL: ADMIN, DF_ADMIN_ORIGIN: '' });
    const { data } = await (await send('/auth/login', { email: 'dev@acme.test' })).json();
    const signedIn = await send('/auth/login', {
      rid: data.rid, email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase',
    });
    cookie = /df_session=[^;]*/.exec(signedIn.headers.get('set-cookie'))[0];
    assert.equal((await send('/auth/switch-store', { storeId: 'seed-store-us' }, { cookie })).status, 200);
  });
  after(() => api?.stop());

  test('a store page cannot switch the store, sign out or write', async () => {
    const other = { storeId: 'seed-store-in' };
    for (const from of [
      { origin: SHOP }, { origin: SHOP, 'sec-fetch-site': 'same-site' }, { origin: 'null' },
      { 'sec-fetch-site': 'cross-site' },
      // Its own word about where it is changes nothing.
      { origin: SHOP, 'x-forwarded-host': new URL(SHOP).host },
    ]) {
      for (const [path, body, type] of [
        ['/auth/switch-store', 'storeId=seed-store-in', FORM],
        ['/auth/switch-store', JSON.stringify(other), 'text/plain'],
        ['/auth/switch-store', other, 'application/json'],
        ['/auth/logout', undefined, null],
        ['/content/pages', 'title=Planted&handle=planted', FORM],
      ]) {
        const answer = await send(path, body, { cookie, ...from, ...(type ? { 'content-type': type } : {}) });
        assert.equal(answer.status, 403, `${path} ${type} ${JSON.stringify(from)}`);
        assert.equal(answer.headers.get('access-control-allow-origin'), null);
      }
    }
    assert.equal((await session()).storeId, 'seed-store-us');
  });

  test('a signed-in write is JSON, whoever sends it', async () => {
    for (const type of [FORM, 'text/plain', 'multipart/form-data; boundary=x']) {
      const answer = await send('/auth/switch-store', 'storeId=seed-store-in', { cookie, 'content-type': type });
      assert.equal(answer.status, 415, type);
    }
    assert.equal((await session()).storeId, 'seed-store-us');
  });

  test('no other origin is told it may read or send credentials', async () => {
    for (const method of ['GET', 'OPTIONS']) {
      const answer = await fetch(`${api.url}/${V}/auth/session`, {
        method, headers: { cookie, origin: SHOP, 'access-control-request-method': 'POST' },
      });
      for (const name of ['access-control-allow-origin', 'access-control-allow-credentials']) {
        assert.equal(answer.headers.get(name), null);
      }
    }
  });

  test('the admin, its server and an app still write', async () => {
    const page = () => ({ title: 'Allowed', handle: `allowed-${randomUUID().slice(0, 8)}` });
    assert.equal((await send('/content/pages', page(), { cookie })).status, 201, 'the admin’s server');
    assert.equal((await send('/content/pages', page(), { cookie, origin: ADMIN })).status, 201, 'the admin');
    // An unknown token is refused as a token, so the origin was not the question.
    const app = await send('/content/pages', page(), { authorization: 'Bearer unknown', origin: 'https://app.test' });
    assert.equal(app.status, 401);
    const exchange = await send('/oauth/token', 'client_id=x&client_secret=y&code=z', { 'content-type': FORM });
    assert.ok(![403, 415].includes(exchange.status), `an app’s server exchanging a code: ${exchange.status}`);
  });

  test('a visitor still sends the contact form, from the store itself', async () => {
    const contact = (origin) => new Promise((resolve, reject) => {
      const host = `acme-us.localhost:${api.port}`;
      const request = httpRequest(`${api.url}/contact`, {
        method: 'POST', headers: { host, origin: origin ?? `http://${host}`, 'content-type': FORM },
      }, (response) => { response.resume(); resolve(response.headers.location ?? String(response.statusCode)); });
      request.on('error', reject);
      request.end('form_type=contact&return_to=/pages/contact&email=reader@example.test&body=A+question+for+you.');
    });
    assert.match(await contact(), /posted=sent/);
    assert.doesNotMatch(await contact('https://elsewhere.test'), /posted=sent/);
  });
});
