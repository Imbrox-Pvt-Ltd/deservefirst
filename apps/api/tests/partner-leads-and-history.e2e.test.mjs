/**
 * apps/api · tests/partner-leads-and-history.e2e.test.mjs
 * A lead from the partner to an operator and back, an app's history as it
 * happens, and its icon.
 *
 * Whether another organization can reach any of it is asked, screen by screen,
 * in partner-screens-isolation.e2e.test.mjs.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const run = Date.now().toString(36);
const LEAD = {
  kind: 'pos', firstName: 'Ann', lastName: 'Merchant', email: `ann-${run}@example.test`, phone: '+33 1 23 45 67 89',
  businessName: `Mill ${run}`, website: 'mill.example', countryCode: 'FR', region: '', opportunity: 'replace-system', note: 'Two\nshops.',
};
const ICON = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><path d="M0 0h16v16H0z"/></svg>';

let api;
let pool;
let owner;
let member;
let operator;
let partnerId;
let store;
let app;

const made = async (answer) => {
  const { status, data, reason, detail } = await answer;
  assert.ok(status === 200 || status === 201, `${status} ${reason} ${detail}`);
  return data;
};
const under = (path) => `/partners/${partnerId}${path}`;

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner leads', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_partnerleads', { MAIL_TRANSPORT: 'memory' });
  const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
  pool = await createMysqlPool(api.database);
  const { address, signIn, signUp } = people(api.url, run);
  operator = await signIn('operator@deservefirst.test');
  for (const moduleId of ['apps', 'developer', 'distribution']) {
    await operator('PUT', `/platform/module-states/${moduleId}`, { releaseState: 'public', reason: 'this suite' });
  }
  owner = await signUp('sales');
  partnerId = (await made(owner('POST', '/partners', { name: `Agency ${run}` }))).id;
  member = await signUp('reader');
  const [[{ id: userId }]] = await pool.query('SELECT id FROM users WHERE email = ?', [address('reader')]);
  const seat = await made(owner('POST', under('/staff'), { userId, role: 'member' }));
  await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [seat.id]);

  store = await made(owner('POST', '/stores', { partnerId, name: `Shop ${run}`, handle: `mill-${run}`, type: 'development' }));
  await made(owner('POST', '/auth/switch-store', { storeId: store.id }));
  app = await made(owner('POST', under('/apps'), {
    name: `App ${run}`, handle: `leads-${run}`, redirectUris: ['https://app.example/cb'], requestedScopes: ['read_products'],
  }));
});

after(async () => {
  await pool?.end();
  await api?.stop();
});

describe('partner leads, referrals and app history', { concurrency: 1 }, () => {
  let lead;

  test('a lead is checked, kept as it was sent, and not sent twice', async (t) => {
    if (!api) return t.skip();
    const refused = await owner('POST', under('/distribution/leads'), { ...LEAD, website: '' });
    assert.deepEqual([refused.status, refused.reason], [422, 'partner.lead.error.required']);
    assert.equal((await owner('POST', under('/distribution/leads'), { ...LEAD, kind: 'gold' })).status, 422);

    lead = await made(owner('POST', under('/distribution/leads'), LEAD));
    assert.deepEqual([lead.status, lead.website, lead.region, lead.note], ['submitted', 'https://mill.example/', null, LEAD.note]);
    const twice = await owner('POST', under('/distribution/leads'), LEAD);
    assert.deepEqual([twice.status, twice.reason], [409, 'partner.lead.error.already']);

    const list = await made(owner('GET', under('/distribution/leads')));
    assert.deepEqual([list.totalCount, list.nodes[0].id], [1, lead.id]);
    assert.deepEqual((await made(owner('GET', under('/distribution/figures')))).leads, { total: 1, thisYear: 1 });
  });

  test('two clicks at once make one lead', async (t) => {
    if (!api) return t.skip();
    const both = { ...LEAD, email: `both-${run}@example.test` };
    const answers = await Promise.all([1, 2, 3].map(() => owner('POST', under('/distribution/leads'), both)));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [201, 409, 409]);
  });

  test('a seat that may only read, reads', async (t) => {
    if (!api) return t.skip();
    assert.equal((await member('GET', under('/distribution/leads'))).status, 200);
    for (const [path, body] of [
      ['/distribution/leads', { ...LEAD, email: 'other@example.test' }],
      [`/apps/${app.id}/navigation-icon`, { svg: ICON }],
    ]) assert.equal((await member('POST', under(path), body)).status, 403, path);
  });

  test('it reaches the operators, and nobody else at that address', async (t) => {
    if (!api) return t.skip();
    for (const who of [owner, member]) {
      assert.equal((await who('GET', '/platform/partner-leads')).status, 403);
      assert.equal((await who('POST', `/platform/partner-leads/${lead.id}/answer`, { accept: true })).status, 403);
    }
    const [found] = await made(operator('GET', `/platform/partner-leads?query=${encodeURIComponent(LEAD.businessName)}&limit=100`));
    assert.ok(found, 'the lead is in the list');
    assert.equal(found.partnerName, `Agency ${run}`);
    assert.equal((await operator('GET', '/platform/partner-leads?query=status:nonsense')).status, 422);
  });

  test('it is answered once, with a reason when it is a no, and the partner is told', async (t) => {
    if (!api) return t.skip();
    const answer = (body) => operator('POST', `/platform/partner-leads/${lead.id}/answer`, body);
    assert.equal((await answer({})).status, 422);
    assert.equal((await answer({ accept: false, answer: ' ' })).reason, 'platform.leads.error.reason');
    await made(answer({ accept: false, answer: 'We know them already.' }));
    assert.equal((await answer({ accept: true })).status, 409);
    assert.equal((await operator('POST', '/platform/partner-leads/none/answer', { accept: true })).status, 404);

    const own = (await made(owner('GET', under('/distribution/leads')))).nodes.find(({ id }) => id === lead.id);
    assert.deepEqual([own.status, own.answer], ['declined', 'We know them already.']);
    const { nodes } = await made(member('GET', under('/auth/notifications')));
    assert.deepEqual(nodes.map(({ kind, subject, detail }) => [kind, subject, detail]), [['lead-declined', LEAD.businessName, 'We know them already.']]);
    // Answered, so the same person may be put forward again.
    assert.equal((await owner('POST', under('/distribution/leads'), LEAD)).status, 201);
  });

  test('a store the partner opened is a referral', async (t) => {
    if (!api) return t.skip();
    const { nodes, totalCount } = await made(owner('GET', under('/distribution/referrals')));
    assert.deepEqual([totalCount, nodes[0].storeName, nodes[0].transferredAt], [1, `Shop ${run}`, null]);
    assert.deepEqual((await made(owner('GET', under('/distribution/figures')))).referrals, { active: 1, thisYear: 1 });
    await pool.query("UPDATE partner_store_links SET created_by_partner = 0, status = 'pending', transferred_at = NOW(3) WHERE store_id = ?", [store.id]);
    const later = await made(owner('GET', under('/distribution/referrals')));
    assert.ok(later.nodes[0].transferredAt, 'handed over, and still theirs to have referred');
    await pool.query("UPDATE partner_store_links SET created_by_partner = 1, status = 'active', transferred_at = NULL WHERE store_id = ?", [store.id]);
  });

  test('what happens to an app is written down as it does', async (t) => {
    if (!api) return t.skip();
    const history = async (query = '') => (await made(owner('GET', under(`/apps/${app.id}/history${query}`)))).nodes;
    assert.deepEqual(await history(), []);

    const version = await made(owner('POST', under(`/apps/${app.id}/versions`), { name: 'v1' }));
    await made(owner('POST', under(`/versions/${version.id}/release`), {}));
    const { version: row } = (await made(owner('GET', under('/apps')))).find(({ id }) => id === app.id);
    await made(owner('PATCH', under(`/apps/${app.id}`), { status: 'published', version: row ?? 1 }));

    const consent = () => made(owner('POST', '/oauth/authorize', {
      clientId: app.clientId, redirectUri: 'https://app.example/cb', scopes: ['read_products'], tokenType: 'offline',
    }));
    await consent();
    await consent(); // The same again: nothing happened.
    await made(owner('DELETE', `/apps/installations/${app.id}`));
    await consent();
    await made(operator('POST', `/platform/apps/${app.id}/suspension`, { suspend: true, reason: 'Checking it.' }));
    await made(operator('POST', `/platform/apps/${app.id}/suspension`, { suspend: false }));

    const all = await history();
    assert.deepEqual(all.map(({ kind }) => kind).reverse(), [
      'version-released', 'installed', 'uninstalled', 'installed', 'suspended', 'reactivated',
    ]);
    assert.equal(all.find(({ kind }) => kind === 'installed').storeName, `Shop ${run}`);
    assert.equal(all.at(-1).detail, 'v1');
    assert.equal((await history(`?query=mill-${run}`)).length, 3);
    await pool.query("INSERT INTO store_domains (id, store_id, handle, host, role, status, verification_token) VALUES (?, ?, ?, ?, 'alias', 'verified', ?)",
      [`d-${run}`, store.id, `d-${run}`, `own-${run}.example`, run]);
    assert.equal((await history(`?query=own-${run}.example`)).length, 3, 'by the domain of the store');
    assert.equal((await history('?query=kind:installed')).length, 2);
    assert.equal((await history('?query=nobody-here')).length, 0);
    assert.equal((await owner('GET', under(`/apps/${app.id}/history?query=kind:x`))).status, 422);

    const told = (await made(owner('GET', under('/auth/notifications')))).nodes.map(({ kind }) => kind);
    assert.deepEqual(told, ['app-reactivated', 'app-suspended', 'lead-declined']);
  });

  test('an icon is cleaned, kept, shown to the merchant, and taken away', async (t) => {
    if (!api) return t.skip();
    const save = (svg) => owner('POST', under(`/apps/${app.id}/navigation-icon`), { svg });
    assert.equal((await save('<p>no</p>')).reason, 'partner.appNav.error.notSvg');
    await made(save(ICON.replace('<path', '<script>alert(1)</script><path onclick="x"')));
    const { navigationIcon } = await made(owner('GET', under(`/apps/${app.id}/about`)));
    assert.match(navigationIcon, /<path/);
    assert.doesNotMatch(navigationIcon, /script|onclick/);
    const installed = (await made(owner('GET', '/apps/installations'))).find(({ appId }) => appId === app.id);
    assert.equal(installed.navigationIcon, navigationIcon);
    await made(save(null));
    assert.equal((await made(owner('GET', under(`/apps/${app.id}/about`)))).navigationIcon, null);
  });
});
