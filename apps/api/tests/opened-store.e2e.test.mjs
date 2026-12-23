/**
 * apps/api · tests/opened-store.e2e.test.mjs
 * Two tabs, two stores, one session: the older tab changes nothing.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

describe('a page whose store is no longer the session’s', { skip: OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}` }, () => {
  let api;
  let cookie = '';
  const send = async (method, path, body, opened) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: { 'content-type': 'application/json', cookie, ...(opened ? { 'x-store-handle': opened } : {}) },
      body: body && JSON.stringify(body),
    });
    return { status: response.status, set: response.headers.get('set-cookie'), body: await response.json() };
  };
  const enter = (storeId) => send('POST', '/auth/switch-store', { storeId });
  const nameNow = async () => (await send('GET', '/auth/store-profile')).body.data.name;

  before(async () => {
    api = await startOwnApi('_opened');
    const signedIn = await send('POST', '/auth/login', { email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' });
    cookie = /df_session=[^;]*/.exec(signedIn.set)[0];
  });
  after(() => api?.stop());

  test('is refused, reads and writes alike, and both stores stay as they were', async () => {
    await enter('seed-store-in');
    const india = await nameNow();
    await enter('seed-store-us');
    const us = await nameNow();

    for (const [method, path, body] of [
      ['PATCH', '/auth/store-profile', { name: 'Wrong' }],
      ['POST', '/content/pages', { title: 'Wrong' }],
      ['DELETE', '/content/menus/none', undefined],
      ['GET', '/content/pages', undefined],
    ]) {
      const refused = await send(method, path, body, 'acme-in');
      assert.equal(refused.status, 412, `${method} ${path} ${JSON.stringify(refused.body)}`);
      const [error] = refused.body.errors;
      assert.deepEqual([error.code, error.reason, error.params], ['precondition_failed', 'error.otherStore', { store: 'acme-in' }]);
    }

    assert.equal(await nameNow(), us);
    await enter('seed-store-in');
    assert.equal(await nameNow(), india);
  });

  test('works again once the session is back in that store', async () => {
    await enter('seed-store-us');
    const name = await nameNow();
    assert.equal((await send('PATCH', '/auth/store-profile', { name }, 'acme-us')).status, 200);
  });

  test('a store that is not theirs is refused, not entered', async () => {
    await enter('seed-store-us');
    assert.equal((await send('GET', '/content/pages', undefined, 'somebody-elses')).status, 412);
  });
});
