/**
 * apps/api · tests/partner-screens-isolation.e2e.test.mjs
 * Everything the partner dashboard, the Dev dashboard and the organization
 * screen read, asked for by somebody of another organization: refused, and
 * nothing of the first one in the answer.
 *
 * With every module of these screens switched on, so the answer is about whose
 * it is and not about what is released. Then with them switched off.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const run = Date.now().toString(36);
/** In every name the first organization gives, so one search finds any of them. */
const MARK = `Quillfeather${run}`;
/** Billing is here because apps cannot go while it stays. */
const MODULES = ['apps', 'developer', 'distribution', 'catalogs', 'ads', 'functions', 'billing'];

let api;
let owner;
let stranger;
let release;
let first;
let second;
let app;
let screens;

const made = async (answer) => {
  const { status, data, reason, detail } = await answer;
  assert.ok(status === 200 || status === 201, `${status} ${reason} ${detail}`);
  return data;
};

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner screens', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_partnerscreens', { MAIL_TRANSPORT: 'memory' });
  const { signIn, signUp } = people(api.url, run);
  const operator = await signIn('operator@deservefirst.test');
  release = async (releaseState) => {
    let last;
    // Some wait for another, so round until nothing moves.
    for (let round = 0; round < 6; round += 1) {
      const states = await made(operator('GET', '/platform/module-states'));
      const left = states.filter((state) => MODULES.includes(state.moduleId) && state.releaseState !== releaseState);
      if (left.length === 0) return;
      for (const { moduleId } of left) {
        last = await operator('PUT', `/platform/module-states/${moduleId}`, { releaseState, reason: 'this suite' });
      }
    }
    assert.fail(`the modules did not become ${releaseState}: ${JSON.stringify(last)}`);
  };
  await release('public');

  owner = await signUp('first');
  stranger = await signUp('second');
  first = (await made(owner('POST', '/partners', { name: MARK }))).id;
  second = (await made(stranger('POST', '/partners', { name: 'Somebody else' }))).id;
  const store = await made(owner('POST', '/stores', {
    partnerId: first, name: `${MARK} shop`, handle: `shop-${run}`, type: 'development',
  }));
  app = (await made(owner('POST', `/partners/${first}/apps`, {
    name: `${MARK} app`, handle: `app-${run}`, redirectUris: ['https://example.test/cb'], requestedScopes: [],
  }))).id;
  const catalog = await made(owner('POST', `/partners/${first}/catalogs`, { name: `${MARK} catalog`, handle: `cat-${run}` }));
  const ad = await made(owner('POST', `/partners/${first}/ads`, { name: `${MARK} ad`, appId: app, placement: 'app-directory' }));
  const lead = await made(owner('POST', `/partners/${first}/distribution/leads`, {
    kind: 'b2b', firstName: 'Ann', lastName: MARK, email: `lead-${run}@example.test`, businessName: `${MARK} mill`,
    countryCode: 'FR', opportunity: 'unknown',
  }));
  await made(operator('POST', `/platform/partner-leads/${lead.id}/answer`, { accept: true, answer: `${MARK} is welcome` }));
  await made(owner('POST', '/auth/switch-store', { storeId: store.id }));

  screens = {
    'the frame and the settings': '',
    Home: '/module-access',
    Users: '/staff',
    Stores: '/stores',
    Apps: '/apps',
    'one app: API health': `/apps/${app}/health`,
    'one app: versions': `/apps/${app}/versions`,
    'one app: functions': `/apps/${app}/functions`,
    'one app: overview': `/apps/${app}/about`,
    'one app: history': `/apps/${app}/history`,
    Leads: '/distribution/leads',
    Referrals: '/distribution/referrals',
    'Home: figures': '/distribution/figures',
    Notifications: '/auth/notifications',
    Catalogs: '/catalogs',
    'who took a catalog': `/catalogs/${catalog.id}/adoptions`,
    'what is in a catalog': `/catalogs/${catalog.id}/items`,
    'App ads': '/ads',
    'one ad': `/ads/${ad.id}`,
    Search: `/search?q=${MARK}`,
  };
});

after(() => api?.stop());

describe('the partner and developer screens', { concurrency: 1 }, () => {
  test('answer their own organization', async (t) => {
    if (!api) return t.skip();
    for (const [screen, path] of Object.entries(screens)) {
      const { status, reason } = await owner('GET', `/partners/${first}${path}`);
      assert.equal(status, 200, `${screen}: ${reason}`);
    }
    // The mark really is in what they show, or not finding it below proves nothing.
    for (const path of ['', '/stores', '/apps', '/catalogs', '/ads', `/search?q=${MARK}`, `/apps/${app}/about`,
      '/distribution/leads', '/distribution/referrals', '/auth/notifications']) {
      assert.ok(JSON.stringify((await owner('GET', `/partners/${first}${path}`)).data).includes(MARK), path);
    }
  });

  test('give a member of another organization nothing of it', async (t) => {
    if (!api) return t.skip();
    for (const [screen, path] of Object.entries(screens)) {
      const answer = await stranger('GET', `/partners/${first}${path}`);
      assert.ok([403, 404].includes(answer.status), `${screen} answered ${answer.status}`);
      assert.ok(!JSON.stringify(answer).includes(MARK), `${screen} says whose it is`);
    }
  });

  test('do not serve what is the other one\'s under an address of one\'s own', async (t) => {
    if (!api) return t.skip();
    for (const [screen, path] of Object.entries(screens)) {
      const answer = await stranger('GET', `/partners/${second}${path}`);
      assert.ok(!JSON.stringify(answer.data ?? null).replaceAll(`"query":"${MARK}"`, '').includes(MARK), screen);
    }
  });

  test('refuse a change from outside', async (t) => {
    if (!api) return t.skip();
    for (const [method, path, body] of [
      ['PATCH', '', { name: 'Taken', version: 1 }],
      ['POST', '/apps', { name: 'Mine', handle: `mine-${run}`, redirectUris: [], requestedScopes: [] }],
      ['PATCH', `/apps/${app}`, { status: 'published', version: 1 }],
      ['POST', `/apps/${app}/versions`, { name: 'v9', scopes: [] }],
      ['POST', '/catalogs', { name: 'Mine', handle: `mine-${run}` }],
      ['POST', '/ads', { name: 'Mine', appId: app, placement: 'app-directory' }],
      ['POST', '/distribution/leads', { kind: 'b2b', firstName: 'A', lastName: 'B', email: 'a@example.test', businessName: 'C', countryCode: 'FR', opportunity: 'unknown' }],
      ['POST', `/apps/${app}/navigation-icon`, { svg: null }],
    ]) {
      const { status } = await stranger(method, `/partners/${first}${path}`, body);
      assert.ok([403, 404].includes(status), `${method} ${path} answered ${status}`);
    }
    assert.equal((await owner('GET', `/partners/${first}`)).data.name, MARK);
    assert.equal((await owner('GET', `/partners/${first}/apps`)).data.length, 1);
  });

  test('the organization screen is the session\'s own, never one that is named', async (t) => {
    if (!api) return t.skip();
    assert.ok(JSON.stringify((await owner('GET', '/auth/organization')).data).includes(MARK));
    for (const path of ['/auth/organization', '/auth/organization/users', '/auth/organization/roles']) {
      const answer = await stranger('GET', path);
      assert.ok(!JSON.stringify(answer).includes(MARK), path);
    }
  });

  test('serve nothing of a module that is switched off, to its own organization either', async (t) => {
    if (!api) return t.skip();
    await release('off');
    for (const path of ['/apps', `/apps/${app}/versions`, `/apps/${app}/history`, '/distribution/leads', '/catalogs', '/ads']) {
      const answer = await owner('GET', `/partners/${first}${path}`);
      assert.equal(answer.status, 403, path);
      assert.ok(!JSON.stringify(answer).includes(MARK), path);
    }
    // What was decided about a lead goes with the leads.
    assert.ok(!JSON.stringify((await owner('GET', `/partners/${first}/auth/notifications`)).data).includes(MARK));
    for (const path of ['', '/stores', '/staff', '/module-access']) {
      assert.equal((await owner('GET', `/partners/${first}${path}`)).status, 200, path);
    }
  });
});
