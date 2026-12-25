/**
 * apps/api · tests/visitor-privacy.e2e.test.mjs
 * The cookie banner and custom pixels over HTTP: who may change them, that they
 * stay in their store, and that the next visitor sees what was saved.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { inviteWith } from './colleagues.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let us;
let india;

const ok = async (call, method, path, body) => {
  const answer = await call(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.status} ${JSON.stringify(answer.errors)}`);
  return answer.data;
};
const hire = async (as, permissions) => {
  const role = await ok(us, 'POST', '/auth/organization/roles', { name: `${as} ${run}`, permissions });
  const invited = await inviteWith(us, role.id, { ask: (method, path, body, call) => ok(call, method, path, body), storeId: US, run, as });
  return (await merchantOf(ask, { ...invited, storeId: US })).admin;
};
const visit = (store, path = '/') => ask(`acme-${store}.localhost`, path);

before(async () => {
  if (skip) return;
  api = await startOwnApi('_visitorprivacy', { MAIL_TRANSPORT: 'memory' });
  ask = askerOf(api);
  us = (await merchantOf(ask, { storeId: US })).admin;
  india = (await merchantOf(ask, { storeId: IN })).admin;
  // The database outlives a run.
  for (const { id } of await ok(us, 'GET', '/storefront/pixels')) await ok(us, 'DELETE', `/storefront/pixels/${id}`);
});
after(() => api?.stop());

test('reading, changing settings and writing pixels are three different rights', { skip }, async () => {
  const pixel = await ok(us, 'POST', '/storefront/pixels', { name: `Rights ${run}` });
  const calls = [
    ['GET', '/storefront/privacy'], ['GET', '/storefront/pixels'],
    ['PUT', '/storefront/privacy', { banner: { on: false } }],
    ['POST', '/storefront/pixels', { name: `Second ${run}` }], ['PUT', `/storefront/pixels/${pixel.id}`, { code: 'a()' }],
    ['DELETE', `/storefront/pixels/${pixel.id}`],
  ];
  const statuses = async (who) => {
    const found = [];
    for (const call of calls) found.push((await who(...call)).status < 300);
    return found;
  };
  assert.deepEqual(await statuses(await hire('nobody', ['store.read'])), [false, false, false, false, false, false]);
  assert.deepEqual(await statuses(await hire('reader', ['store.read', 'store.settings.read'])), [true, true, false, false, false, false]);
  assert.deepEqual(
    await statuses(await hire('manager', ['store.read', 'store.settings.read', 'store.settings.manage'])),
    [true, true, true, false, false, false],
    'a pixel runs for every visitor, so the settings right is not enough',
  );
  assert.deepEqual(await statuses(await hire('designer', ['store.read', 'store.settings.read', 'store.themes.read', 'store.themes.manage'])),
    [true, true, false, true, true, true]);
  const anybody = await ask('127.0.0.1', '/2026-01/storefront/pixels');
  assert.equal(anybody.status, 401);
});

test('a store’s pixel does not exist for another store', { skip }, async () => {
  const { id, version } = await ok(us, 'POST', '/storefront/pixels', { name: `Mine ${run}` });
  const live = await ok(us, 'PUT', `/storefront/pixels/${id}`, { code: 'secretOfUs()', connected: true, purposes: [], expectedVersion: version });
  assert.ok(!(await ok(india, 'GET', '/storefront/pixels')).some((one) => one.id === id));
  assert.equal((await india('PUT', `/storefront/pixels/${id}`, { code: 'theirs()' })).status, 404);
  await india('DELETE', `/storefront/pixels/${id}`);
  assert.equal((await ok(us, 'GET', '/storefront/pixels')).find((one) => one.id === id).code, 'secretOfUs()');

  const path = `/platform/pixels/${id}?v=${live.version}`;
  assert.match((await visit('us', path)).body, /secretOfUs\(\)/);
  const elsewhere = await visit('in', path);
  assert.equal(elsewhere.status, 404);
  assert.ok(!elsewhere.body.includes('secretOfUs'));
  assert.ok((await visit('us')).body.includes(path));
  assert.ok(!(await visit('in')).body.includes('/platform/pixels/'));
});

test('what is saved is true for the very next visitor, and only of that store', { skip }, async () => {
  const save = async (on) => {
    const { version } = await ok(us, 'GET', '/storefront/privacy');
    return ok(us, 'PUT', '/storefront/privacy', { banner: { on, regions: ['GB'], title: `Hello ${run}` }, expectedVersion: version });
  };
  const before = await visit('in');
  for (const on of [true, false, true]) {
    await save(on);
    // The second one comes from the page cache.
    for (let time = 0; time < 2; time += 1) assert.equal((await visit('us')).body.includes(`Hello ${run}`), on);
  }
  assert.ok(!before.body.includes(run) && !(await visit('in')).body.includes(run));
  assert.equal((await ok(india, 'GET', '/storefront/privacy')).banner.on, false);
});

test('of two people saving the same screen, the second is told', { skip }, async () => {
  const { version } = await ok(us, 'GET', '/storefront/privacy');
  const answers = await Promise.all(['A', 'B'].map((title) => us('PUT', '/storefront/privacy', { banner: { title }, expectedVersion: version })));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409]);
  assert.equal(answers.find(({ status }) => status === 409).errors[0].reason, 'privacy.error.changed');
});

test('two pixels of one name are not made at once', { skip }, async () => {
  const answers = await Promise.all([1, 2, 3].map(() => us('POST', '/storefront/pixels', { name: `Twice ${run}` })));
  assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409], JSON.stringify(answers.map(({ errors }) => errors)));
});
