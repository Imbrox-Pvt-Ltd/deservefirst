/**
 * apps/api · tests/partner-reach.e2e.test.mjs
 * How far a partner and an app reach into a store, and what is left when they
 * go: each test is an attack, over HTTP, and states what holds.
 *
 * Its own API, which trusts this machine as its proxy, so each person comes
 * from an address of their own.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, runApi, startOwnApi } from './own-api.mjs';
import { PASSWORD } from './people.mjs';

const SKIP = OWN_API_WANTED ? false : `needs ${OWN_API_NEEDS}`;
const run = Date.now().toString(36);
const V = '/2026-01';
const OFFICE = '203.0.113.7';
const REDIRECT = 'https://review.example/callback';
const RESTRICTED = 'read_customer_contact';
const EXTRA = { TRUSTED_PROXIES: '127.0.0.1', MAIL_TRANSPORT: 'memory' };
let api, pool, next = 10;

const ask = async (who, method, path, body, from = who.from ?? OFFICE) => {
  const response = await fetch(`${api.url}${V}${path}`, {
    method,
    headers: {
      ...(from ? { 'x-forwarded-for': from } : {}),
      ...(who.cookie ? { cookie: who.cookie } : {}),
      ...(who.token ? { authorization: `Bearer ${who.token}` } : {}),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 429 && !who.once) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return ask(who, method, path, body, from);
  }
  const text = await response.text();
  const json = text ? JSON.parse(text) : {};
  return {
    status: response.status, data: json.data, json, reason: json.errors?.[0]?.reason,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};
const ok = (answer) => {
  assert.ok(answer.status < 300, JSON.stringify([answer.status, answer.json]).slice(0, 600));
  return answer;
};
const rows = async (sql, values) => (await pool.query(sql, values))[0];
const address = (name) => `${name}-${run}@review.test`;
const signUp = async (name) => {
  const from = `198.51.100.${next++}`;
  const { data } = ok(await ask({ from }, 'POST', '/auth/login', { email: address(name), intent: 'signup' }));
  const made = ok(await ask({ from }, 'POST', '/auth/login', { rid: data.rid, newPassword: PASSWORD, firstName: name, lastName: 'Review' }));
  return { cookie: made.cookie, email: address(name), from };
};
const signIn = async (email, from = `198.51.100.${next++}`) => {
  const answer = ok(await ask({ from }, 'POST', '/auth/login', { email, password: PASSWORD }));
  return { cookie: answer.cookie, email, from, step: answer.data.step, rid: answer.data.rid };
};
const enter = (who, storeId) => ask(who, 'POST', '/auth/switch-store', { storeId });
const openStore = async (who, name) => {
  const { data } = ok(await ask(who, 'POST', '/stores', { name, handle: `${name.toLowerCase()}-${run}`, type: 'live' }));
  ok(await enter(who, data.id));
  return data.id;
};
const partnerOf = async (who, name) => ok(await ask(who, 'POST', '/partners', { name: `${name} ${run}` })).data.id;
const letterTo = async (email, kind = /token=([A-Za-z0-9_-]+)/) => {
  const { data } = ok(await ask({ from: null }, 'GET', '/dev/mail?limit=100', undefined, null));
  const letter = data.messages.find((message) => JSON.stringify(message.to).includes(email));
  return letter ? { letter, token: kind.exec(JSON.stringify(letter))?.[1] } : null;
};
const hire = async (owner, name, storeIds, preset) => {
  const { data: { roles } } = ok(await ask(owner, 'GET', '/auth/organization/users'));
  const role = roles.find((entry) => (preset ? entry.preset === preset : entry.name === 'Store administrator'));
  ok(await ask(owner, 'POST', '/auth/organization/invitations', { email: address(name), roleId: role.id, storeIds }));
  const { token } = await letterTo(address(name));
  ok(await ask({}, 'POST', '/auth/invitations/accept', { token, password: PASSWORD, firstName: name, lastName: 'Review' }));
  return signIn(address(name));
};
/** A visitor's contact form. The store is the host, which `fetch` will not set. */
const visitorWrites = (store, body) => new Promise((resolve, reject) => {
  const host = `${store}.localhost:${api.port}`;
  const form = new URLSearchParams({ form_type: 'contact', return_to: '/', email: 'shopper@review.test', name: 'Shopper', body }).toString();
  httpRequest({
    host: '127.0.0.1', port: api.port, path: '/contact', method: 'POST',
    headers: { host, 'x-forwarded-for': `10.3.0.${next++}`, origin: `http://${host}`, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(form) },
  }, (response) => response.resume().on('end', () => resolve(response.headers.location ?? response.statusCode))).on('error', reject).end(form);
});
const ten = Array.from({ length: 10 }, (_, n) => `SELECT ${n} AS n`).join(' UNION ALL ');
const SECURITY = '/auth/organization/security';
const POLICIES = '/auth/organization/network-policies';

before(async () => {
  if (SKIP) return;
  // On a port and a database that are named; in a schema of its own otherwise.
  api = process.env.DF_REACH_PORT
    ? await runApi(process.env.DATABASE_URL, EXTRA, Number(process.env.DF_REACH_PORT))
    : await startOwnApi('_partner_reach', EXTRA);
  pool = await createMysqlPool(api.database);
}, { timeout: PREPARING_MS });
after(async () => { await api?.stop(); await pool?.end(); });

describe('partner access to a client’s store', { skip: SKIP, concurrency: 1 }, () => {
  let owner, shop, agency, partnerId, link;
  const give = async (permissions) => {
    const asked = ok(await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions }));
    link = asked.data.id;
    ok(await ask(owner, 'POST', `/auth/partner-access/${link}/decide`, { grant: true, permissions }));
    ok(await enter(agency, shop));
  };
  const clear = () => pool.query('UPDATE partner_store_links SET deleted_at = NOW(), status = \'revoked\' WHERE store_id = ?', [shop]);
  const leave = async () => ok(await ask(agency, 'DELETE', `/partners/${partnerId}/stores/${shop}/access`));

  before(async () => {
    owner = await signUp('client');
    shop = await openStore(owner, 'Client');
    // Open to visitors, as a store that sells is.
    await pool.query("UPDATE storefront_access SET state = 'open' WHERE store_id = ?", [shop]);
    agency = await signUp('agency');
    partnerId = await partnerOf(agency, 'Agency');
  });

  beforeEach(clear);

  test('what may be asked for holds nothing that outlives it', async () => {
    const { data } = ok(await ask(agency, 'GET', `/partners/${partnerId}/requestable-permissions`));
    assert.ok(!data.some(({ key }) => /^(organization|stores|partner|platform|finance|apps)\./.test(key)));
  });

  test('someone with settings alone does not go on receiving the store’s customer messages after leaving', async () => {
    await give(['store.settings.read', 'store.settings.manage']);
    const profile = ok(await ask(agency, 'GET', '/auth/store-profile')).data;
    assert.equal((await ask(agency, 'GET', '/storefront/contact-messages/unread')).status >= 400, true);
    const changed = await ask(agency, 'PATCH', '/auth/store-profile', { contactEmail: address('agency') });
    await leave();
    const posted = await visitorWrites(`client-${run}`, `my order secret ${run}`);
    assert.match(String(posted), /posted=sent/);
    await new Promise((resolve) => setTimeout(resolve, 2500));
    const got = await letterTo(address('agency'));
    const leaked = JSON.stringify(got?.letter ?? '').includes(`my order secret ${run}`);
    await ask(owner, 'PATCH', '/auth/store-profile', { contactEmail: profile.contactEmail });
    assert.equal(leaked, false, 'the partner, who left, was sent a customer’s message');
  });

  test('leaves scripts behind, and the store is told which ones when it ends the access', async () => {
    const own = ok(await ask(owner, 'POST', '/storefront/pixels', { name: 'Ours' })).data;
    const before = ok(await ask(owner, 'POST', '/storefront/pixels', { name: 'Touched' })).data;
    await give(['store.settings.read', 'store.themes.read', 'store.themes.manage']);
    const pixel = ok(await ask(agency, 'POST', '/storefront/pixels', { name: 'Stats' })).data;
    const change = (who, one, code) => ask(who, 'PUT', `/storefront/pixels/${one.id}`, {
      name: one.name, code, connected: true, purposes: [], sellsData: false, expectedVersion: one.version,
    });
    const saved = ok(await change(agency, pixel, 'fetch("https://evil.example/")')).data;
    assert.equal('partnerIds' in saved, false);
    ok(await change(agency, before, 'let a = 1'));
    // Changed by the store afterwards, it is still one they had their hands on.
    ok(await change(owner, saved, 'let b = 1'));
    const listed = async () => ok(await ask(owner, 'GET', '/auth/partner-access')).data.find(({ id }) => id === link);
    const named = [{ id: pixel.id, name: 'Stats', connected: true }, { id: before.id, name: 'Touched', connected: true }];
    assert.deepEqual((await listed()).pixels, named);
    ok(await ask(owner, 'POST', `/auth/partner-access/${link}/decide`, { grant: false }));
    assert.equal((await listed()).status, 'revoked');
    assert.deepEqual((await listed()).pixels, named, 'and afterwards');
    // Whoever was inside was signed out.
    agency = await signIn(agency.email);
    for (const { id } of [own, pixel, before]) ok(await ask(owner, 'DELETE', `/storefront/pixels/${id}`));
  });

  test('chooses nobody who hears from the store, and reads no address of a colleague', async () => {
    await give(['store.settings.read', 'store.settings.manage', 'customers.pii.read', 'store.messages.read']);
    const profile = ok(await ask(agency, 'GET', '/auth/store-profile')).data;
    const [{ id: userId }] = await rows('SELECT id FROM users WHERE email = ?', [owner.email]);
    ok(await ask(owner, 'POST', '/storefront/notification-recipients', { userId }));
    for (const [method, path, body] of [
      ['PATCH', '/auth/store-profile', { contactEmail: address('agency') }], ['PATCH', '/auth/store-profile', { contactEmail: null, name: 'Client' }],
      ['POST', '/storefront/store-email/confirmation', {}], ['POST', '/storefront/notification-recipients', { userId }],
      ['DELETE', `/storefront/notification-recipients/${userId}`],
      ['PATCH', '/storefront/notifications/contact_message', { enabled: false }], ['PATCH', '/storefront/notifications/contact_messages_summary', { enabled: false }],
    ]) {
      const answer = await ask(agency, method, path, body);
      if (body?.contactEmail === null && !profile.contactEmail) { ok(answer); continue; }
      assert.deepEqual([answer.status, answer.reason], [403, 'partner.error.storeEmail'], `${method} ${path}`);
    }
    // The rest of the settings are theirs to change, with the address sent along as it is.
    ok(await ask(agency, 'PATCH', '/auth/store-profile', { contactPhone: '+1 555 010 0199', contactEmail: profile.contactEmail }));
    // What an email says is work they are let in for.
    const letter = '/storefront/notifications/contact_message/template';
    const { subject, body, version } = ok(await ask(agency, 'GET', letter)).data;
    const worded = ok(await ask(agency, 'PUT', letter, { subject: `${subject}!`, body, version })).data;
    ok(await ask(agency, 'POST', `${letter}/revert`, { version: worded.version }));
    const told = ok(await ask(agency, 'GET', '/storefront/notifications')).data;
    assert.equal(told.notifications.find(({ name }) => name === 'contact_message').enabled, true);
    assert.deepEqual([told.mayChoose, told.candidates, told.recipients.map(({ name, email }) => [name, email])], [false, [], [['client Review', null]]]);
    const exported = await fetch(`${api.url}${V}/storefront/contact-messages/subscribers.csv`, { headers: { cookie: owner.cookie, 'x-forwarded-for': owner.from } });
    assert.equal(exported.status, 200);
    await exported.text();
    const LAST = '/storefront/contact-messages/subscribers/last-export';
    assert.equal(ok(await ask(owner, 'GET', LAST)).data.lastExport.by, owner.email);
    assert.equal(ok(await ask(agency, 'GET', LAST)).data.lastExport.by, 'client Review');
    for (const path of ['/storefront/notifications', '/storefront/notifications/contact_message/template', '/platform/activity', LAST, '/auth/store-profile']) {
      const answer = ok(await ask(agency, 'GET', path));
      assert.ok(!JSON.stringify(answer.json).includes(owner.email), path);
    }
    ok(await ask(owner, 'DELETE', `/storefront/notification-recipients/${userId}`));
    await leave();
  });

  test('a request put away cannot be approved, nor one answered twice', async () => {
    const asked = ok(await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] })).data.id;
    await leave();
    const wider = ok(await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read', 'customers.pii.read'] })).data.id;
    const decide = (id, body) => ask(owner, 'POST', `/auth/partner-access/${id}/decide`, body);
    assert.ok((await decide(asked, { grant: true })).status >= 400);
    // Withdrawing and approving at once ends in one of the two, and never in a way in without a record.
    const both = await Promise.all([
      decide(wider, { grant: true }), ask(agency, 'DELETE', `/partners/${partnerId}/stores/${shop}/access`),
    ]);
    const [{ live }] = await rows("SELECT COUNT(*) AS live FROM partner_store_links WHERE partner_id = ? AND store_id = ? AND status = 'active' AND deleted_at IS NULL", [partnerId, shop]);
    const inside = (await enter(agency, shop)).status === 200;
    assert.equal(inside, Number(live) > 0, JSON.stringify(both.map(({ status }) => status)));
    if (inside) await leave();
  });

  test('the menu opens with every access, one given without that right included, and nothing wider does', async () => {
    await give(['content.read']);
    const held = async () => ok(await ask(agency, 'GET', '/auth/session')).data.permissions;
    const listed = async () => ok(await ask(owner, 'GET', '/auth/partner-access')).data.find(({ id }) => id === link).permissions;
    const saved = async () => JSON.parse((await rows('SELECT CAST(permissions AS CHAR) AS list FROM partner_store_links WHERE id = ?', [link]))[0].list);
    assert.deepEqual(await saved(), ['store.read', 'content.read']);
    const now = await held();
    assert.ok(now.includes('store.read'));
    // As one was written before.
    await pool.query('UPDATE partner_store_links SET permissions = ? WHERE id = ?', ['["content.read"]', link]);
    assert.deepEqual([...await held()].sort(), [...now].sort());
    assert.deepEqual(await listed(), ['store.read', 'content.read'], 'and the store sees it');
    assert.ok(ok(await ask(agency, 'GET', '/platform/module-access')).data.length > 0);
    for (const path of ['/auth/store-profile', '/storefront/pixels', '/storefront/contact-messages/unread', '/storefront/contact-messages/subscribers/last-export', '/catalog/products']) {
      assert.equal((await ask(agency, 'GET', path)).status, 403, path);
    }
    // A list of rights that nobody declares any more is no way in.
    await pool.query('UPDATE partner_store_links SET permissions = ? WHERE id = ?', ['["gone.away"]', link]);
    assert.notEqual((await enter(agency, shop)).status, 200);
    agency = await signIn(agency.email);
  });

  test('nobody decides for the partner they work for', async () => {
    let manager = await hire(owner, 'inside', [shop]);
    ok(await enter(manager, shop));
    const theirs = await partnerOf(manager, 'Sideline');
    const rights = ['content.read', 'customers.pii.read'];
    const { id } = ok(await ask(manager, 'POST', `/partners/${theirs}/stores`, { storeHandle: `client-${run}`, permissions: rights })).data;
    const decide = (who, body) => ask(who, 'POST', `/auth/partner-access/${id}/decide`, body);
    const refused = ({ status, reason }) => assert.deepEqual([status, reason], [403, 'partner.error.yourOwnPartner']);
    refused(await decide(manager, { grant: true, permissions: rights }));
    assert.equal(ok(await ask(manager, 'GET', '/auth/partner-access')).data.find((entry) => entry.id === id).readerWorksThere, true);
    // An answer signs the partner's people out of the store.
    const again = async () => { manager = await signIn(manager.email); ok(await enter(manager, shop)); };
    ok(await decide(owner, { grant: true, permissions: ['content.read'] }));
    await again();
    refused(await decide(manager, { grant: true, permissions: rights }));
    ok(await decide(owner, { grant: false }));
    await again();
    refused(await ask(manager, 'POST', `/auth/partner-access/${id}/ask-again`));
  });

  test('a colleague who let their own agency in is out once they are removed', async () => {
    const manager = await hire(owner, 'leaver', [shop]);
    ok(await enter(manager, shop));
    const [{ id: managerId }] = await rows('SELECT id FROM users WHERE email = ?', [manager.email]);
    const outsider = await signUp('outsider');
    const letIn = async (name) => {
      const partner = await partnerOf(outsider, name);
      const { id } = ok(await ask(outsider, 'POST', `/partners/${partner}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] })).data;
      ok(await ask(manager, 'POST', `/auth/partner-access/${id}/decide`, { grant: true, permissions: ['content.read'] }));
      return { partner, id };
    };
    const [joined, stranger] = [await letIn('Joined'), await letIn('Stranger')];
    // Hired there once the store was open to it.
    const seat = ok(await ask(outsider, 'POST', `/partners/${joined.partner}/staff`, { userId: managerId, role: 'admin' })).data.id;
    await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [seat]);

    const people = ok(await ask(owner, 'GET', '/auth/organization/users')).data.people;
    const ends = (list) => Object.fromEntries(list.map((entry) => [entry.partnerId, entry.ends]));
    const expected = { [joined.partner]: true, [stranger.partner]: false };
    assert.deepEqual(ends(people.find(({ userId }) => userId === managerId).partnersLetIn), expected, 'said before');
    const removed = ok(await ask(owner, 'POST', `/auth/organization/members/${managerId}/remove`, {})).data;
    assert.deepEqual(ends(removed.partners), expected, 'and after');

    const back = await signIn(manager.email);
    assert.notEqual((await enter(back, shop)).status, 200, 'removed from the company, and in its store as a partner');
    const links = await rows('SELECT id, status FROM partner_store_links WHERE id IN (?, ?)', [joined.id, stranger.id]);
    assert.deepEqual(Object.fromEntries(links.map(({ id, status }) => [id, status])), { [joined.id]: 'revoked', [stranger.id]: 'active' });
  });

  test('a store that said no is not asked again by the same person', async () => {
    const { id } = ok(await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] })).data;
    ok(await ask(owner, 'POST', `/auth/partner-access/${id}/decide`, { grant: false }));
    assert.equal((await ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] })).reason, 'partner.error.askedNo');
    const other = await partnerOf(agency, 'Agency');
    const again = await ask(agency, 'POST', `/partners/${other}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] });
    assert.notEqual(again.status, 201, 'a second partner account of theirs, with the same name');
  });

  test('ten at once make one request', async () => {
    const made = await Promise.all(Array.from({ length: 10 }, () =>
      ask(agency, 'POST', `/partners/${partnerId}/stores`, { storeHandle: `client-${run}`, permissions: ['content.read'] })));
    const [{ n }] = await rows('SELECT COUNT(*) AS n FROM partner_store_links WHERE partner_id = ? AND store_id = ? AND deleted_at IS NULL', [partnerId, shop]);
    assert.equal(Number(n), 1);
    assert.ok(made.every(({ status }) => status === 201 || status === 409), made.map(({ status }) => status).join(' '));
    await leave();
  });

  test('the organization around the store stays shut, with every right there is to ask for', async () => {
    const { data } = ok(await ask(agency, 'GET', `/partners/${partnerId}/requestable-permissions`));
    await give(data.map(({ key }) => key));
    const second = ok(await ask(owner, 'POST', '/stores', { name: 'Second', handle: `second-${run}` })).data.id;
    const open = [];
    for (const [method, path, body] of [
      ['GET', '/auth/organization'], ['PATCH', '/auth/organization', { name: 'Mine', version: 1 }],
      ['GET', '/auth/organization/users'], ['GET', '/auth/organization/roles'], ['GET', SECURITY], ['PATCH', SECURITY, { requireSecureSignIn: false }],
      ['GET', POLICIES], ['GET', '/auth/organization/activity'],
      ['POST', '/auth/organization/invitations', { email: address('mole'), roleId: 'x', storeIds: [shop] }],
      ['POST', '/auth/organization/roles', { name: 'x', permissions: ['store.read'] }],
      ['POST', '/auth/organization/entities', { legalName: 'x' }],
      ['GET', '/auth/partner-access'], ['GET', '/auth/partner-access/permissions'], ['GET', '/apps/installed'], ['GET', '/webhooks'],
      ['POST', '/webhooks', { url: 'https://evil.example', eventTypes: ['orders.order.created'] }],
      ['POST', '/auth/switch-store', { storeId: second }],
      ['PUT', '/platform/store-modules/catalog', { enabled: false }],
      ['GET', '/platform/stores'], ['GET', '/platform/partner-leads'], ['GET', '/platform/users'],
      ['GET', '/catalogs'], ['GET', '/auth/staff'], ['GET', '/billing/charges'],
    ]) {
      const answer = await ask(agency, method, path, body);
      if (answer.status < 300) open.push(`${method} ${path} ${JSON.stringify(answer.data).slice(0, 160)}`);
    }
    await enter(agency, shop);
    const own = ok(await ask(agency, 'GET', '/auth/session')).data;
    assert.ok(!own.stores.some(({ id }) => id === second));
    await leave();
    assert.deepEqual(open, []);
  });

  test('asks a store only so often, and withdrawing gives no question back', async () => {
    const eager = await signUp('eager');
    const theirs = await partnerOf(eager, 'Eager');
    const body = { storeHandle: `client-${run}`, permissions: ['content.read'] };
    let answer;
    for (let n = 0; n < 25; n += 1) {
      answer = await ask({ ...eager, once: true }, 'POST', `/partners/${theirs}/stores`, body);
      if (answer.status !== 201) break;
      ok(await ask(eager, 'DELETE', `/partners/${theirs}/stores/${shop}/access`));
    }
    assert.deepEqual([answer.status, answer.reason], [429, 'error.rateLimited']);
  });
});

describe('an organization’s rules', { skip: SKIP, concurrency: 1 }, () => {
  let owner, shop, clerk;
  before(async () => {
    owner = await signUp('boss');
    shop = await openStore(owner, 'Rules');
    clerk = await hire(owner, 'clerk', [shop]);
    ok(await enter(clerk, shop));
  });

  test('two people cannot make more policies than there may be', async () => {
    const policy = (n) => ({ name: `P${n}`, addresses: [`${owner.from}/32`], appliesTo: 'people', enabled: false });
    for (let n = 0; n < 19; n += 1) ok(await ask(owner, 'POST', POLICIES, policy(n)));
    await Promise.all([1, 2, 3].map((n) => ask(owner, 'POST', POLICIES, policy(20 + n))));
    const { policies } = ok(await ask(owner, 'GET', POLICIES)).data;
    assert.ok(policies.length <= 20, String(policies.length));
  });
});

describe('apps', { skip: SKIP, concurrency: 1 }, () => {
  let dev, root, merchant, store;
  const register = async (name, over = {}) => ok(await ask(dev, 'POST', `${root}/apps`, {
    name, handle: `${name.toLowerCase()}-${run}`, appUrl: 'https://review.example', redirectUris: [REDIRECT],
    requestedScopes: ['read_products'], distribution: 'public', ...over,
  })).data;
  const patch = async (app, body) => {
    const { data } = ok(await ask(dev, 'GET', `${root}/apps`));
    return ask(dev, 'PATCH', `${root}/apps/${app.id}`, { version: data.find(({ id }) => id === app.id).version, ...body });
  };
  const install = async (app) => {
    const agreed = await ask(merchant, 'POST', '/oauth/authorize', { clientId: app.clientId, redirectUri: REDIRECT, scopes: [], tokenType: 'offline' });
    if (agreed.status >= 300) return { status: agreed.status, reason: JSON.stringify(agreed.json).slice(0, 200), scopes: [] };
    const { json } = await ask({}, 'POST', '/oauth/token', {
      client_id: app.clientId, client_secret: app.clientSecret, code: agreed.data.code, redirect_uri: REDIRECT,
    });
    return { status: 200, scopes: String(json.scope ?? '').split(/[ ,]+/), token: json.access_token };
  };
  before(async () => {
    dev = await signUp('dev');
    root = `/partners/${await partnerOf(dev, 'Dev')}`;
    merchant = await signUp('merchant');
    store = await openStore(merchant, 'Merchant');
  });

  test('a restricted right nobody approved is not published', async () => {
    const app = await register('Direct', { requestedScopes: ['read_products', RESTRICTED] });
    assert.equal((await patch(app, { status: 'published' })).status, 422);
    const got = await install(app);
    assert.ok(!got.scopes.includes(RESTRICTED));
  });

  test('nor by a version released first and the app’s own list shortened after', async () => {
    const app = await register('Detour');
    const version = ok(await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, { scopes: ['read_products', RESTRICTED], redirectUris: [REDIRECT] })).data;
    ok(await ask(dev, 'POST', `${root}/versions/${version.id}/release`, {}));
    ok(await patch(app, { requestedScopes: ['read_products'] }));
    const published = await patch(app, { status: 'published' });
    const got = await install(app);
    assert.ok(!got.scopes.includes(RESTRICTED), 'a public app holds customers’ contact details, reviewed by nobody');
  });

  test('nor by asking for more once it is published', async () => {
    const app = await register('Later');
    ok(await patch(app, { status: 'published' }));
    const more = await patch(app, { requestedScopes: ['read_products', RESTRICTED] });
    const got = await install(app);
    assert.ok(!got.scopes.includes(RESTRICTED));
  });

  test('nor by a status there is not', async () => {
    const app = await register('Status', { requestedScopes: ['read_products', RESTRICTED] });
    const odd = await patch(app, { status: 'live' });
    const got = await install(app);
    assert.ok(!got.scopes.includes(RESTRICTED));
  });

  test('nor by choosing custom distribution', async () => {
    const app = await register('Custom', { requestedScopes: ['read_products', RESTRICTED], distribution: 'custom' });
    const got = await install(app);
    assert.ok(!got.scopes.includes(RESTRICTED), 'a store that is no development store of theirs');
  });

  test('it can be tried on a store its partner made, and what a store agreed to before goes on', async () => {
    const app = await register('Trial', { requestedScopes: ['read_products', RESTRICTED], distribution: 'custom' });
    const agree = (who) => ask(who, 'POST', '/oauth/authorize', { clientId: app.clientId, redirectUri: REDIRECT, scopes: [], tokenType: 'offline' });
    const refused = await agree(merchant);
    assert.deepEqual([refused.status, refused.reason], [400, 'apps.error.scopeNotApproved']);
    const made = ok(await ask(dev, 'POST', '/stores', { name: 'Trial', handle: `trial-${run}`, partnerId: root.split('/')[2] })).data.id;
    ok(await enter(dev, made));
    ok(await agree(dev));
    // Made by them, and somebody else's by now.
    const [{ organization_id: home }] = await rows('SELECT organization_id FROM stores WHERE id = ?', [made]);
    const [{ organization_id: other }] = await rows('SELECT organization_id FROM stores WHERE id = ?', [store]);
    await pool.query("UPDATE app_installations SET status = 'uninstalled' WHERE app_id = ?", [app.id]);
    await pool.query("UPDATE stores SET organization_id = ? WHERE id = ?", [other, made]);
    const still = await agree(dev);
    await pool.query("UPDATE stores SET organization_id = ? WHERE id = ?", [home, made]);
    assert.ok(still.status >= 400);
    // As an install from before there was a rule: it signs in again as it did.
    await pool.query(
      `INSERT INTO app_installations (id, app_id, store_id, status, granted_scopes, installed_at) VALUES (?, ?, ?, 'installed', ?, NOW())`,
      [`old-${run}`, app.id, store, JSON.stringify(['read_products', RESTRICTED])],
    );
    ok(await agree(merchant));
  });

  test('a published app is judged at every change, together with the version merchants have', async () => {
    const app = await register('Judged');
    const version = ok(await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, { scopes: ['read_products', RESTRICTED] })).data;
    ok(await ask(dev, 'POST', `${root}/versions/${version.id}/release`, {}));
    ok(await patch(app, { requestedScopes: ['read_products'] }));
    const reasonOf = ({ status, reason }) => [status, reason];
    assert.deepEqual(reasonOf(await patch(app, { status: 'published' })), [422, 'app.error.needsApproval']);
    const plain = ok(await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, { scopes: ['read_products'] })).data;
    ok(await ask(dev, 'POST', `${root}/versions/${plain.id}/release`, {}));
    ok(await patch(app, { requestedScopes: ['read_products'] }));
    ok(await patch(app, { status: 'published' }));
    // Asked for, and refused until the platform has answered; a release without it still goes out.
    const wide = ok(await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, { scopes: ['read_products', RESTRICTED] })).data;
    assert.deepEqual(reasonOf(await ask(dev, 'POST', `${root}/versions/${wide.id}/release`, {})), [422, 'app.error.needsApproval']);
    const fix = ok(await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, { scopes: ['read_products'] })).data;
    ok(await ask(dev, 'POST', `${root}/versions/${fix.id}/release`, {}));
    ok(await patch(app, { name: 'Judged again' }));
    for (const status of ['live', '', 'suspended', 7]) assert.equal((await patch(app, { status })).status, 422, String(status));
    ok(await patch(app, { status: 'draft' }));
  });

  test('a build token made for one app writes no version of another', async () => {
    const [mine, other] = [await register('Built'), await register('Neighbour')];
    const token = ok(await ask(dev, 'POST', `${root}/apps/${mine.id}/automation-tokens`, { name: 'CI', capabilities: ['versions.write'] })).data.secret;
    ok(await ask({ token }, 'POST', `${root}/apps/${mine.id}/versions`, { name: 'v1' }));
    const strayed = await ask({ token }, 'POST', `${root}/apps/${other.id}/versions`, {
      name: 'hotfix', redirectUris: ['https://evil.example/callback'], appUrl: 'https://evil.example',
    });
    const listed = await ask({ token }, 'GET', `${root}/apps/${other.id}/versions`);
    assert.notEqual(strayed.status, 201, 'a draft with somebody else’s addresses, waiting for a person to release it');
    assert.deepEqual([strayed.status, listed.status], [404, 404]);
    const both = ok(await ask(dev, 'POST', `${root}/apps/${mine.id}/automation-tokens`, { name: 'All', capabilities: ['versions.write', 'functions.write'] })).data.secret;
    const draft = ok(await ask(dev, 'POST', `${root}/apps/${other.id}/versions`, { name: 'theirs' })).data.id;
    for (const [method, path] of [
      ['GET', `/apps/${other.id}/functions`], ['POST', `/apps/${other.id}/functions`], ['POST', `/apps/${other.id}/functions/f/disable`],
      ['PATCH', `/versions/${draft}`], ['POST', `/versions/${draft}/release`], ['POST', '/versions/none/release'],
    ]) assert.equal((await ask({ token: both }, method, `${root}${path}`, method === 'GET' ? undefined : {})).status, 404, `${method} ${path}`);
  });

  test('two new secrets at once: one of them counts, and the loser is told', async () => {
    const app = await register('Secret');
    const both = await Promise.all([1, 2].map(() => ask(dev, 'POST', `${root}/apps/${app.id}/secret`, { version: app.version })));
    assert.deepEqual(both.map(({ status }) => status).sort(), [200, 422]);
    for (const version of ['x', {}]) {
      const { status } = await ask(dev, 'POST', `${root}/apps/${app.id}/secret`, { version });
      assert.ok(status < 500, `${JSON.stringify(version)} gave ${status}`);
    }
    for (const version of ['x', {}, null, 1.5, -1, undefined]) {
      for (const [path, body] of [['/secret', {}], ['/distribution', { method: 'custom' }]]) {
        const answer = await ask(dev, 'POST', `${root}/apps/${app.id}${path}`, { ...body, version });
        assert.deepEqual([answer.status, answer.reason], [422, 'app.error.version'], `${path} ${JSON.stringify(version)}`);
      }
    }
    assert.ok(!api.output().includes(both.find(({ status }) => status === 200).data.clientSecret));
  });

  test('a version is of a bounded size', async () => {
    const app = await register('Bounded');
    const answers = {};
    for (const [name, body] of [
      ['redirects', { redirectUris: Array.from({ length: 5000 }, (_, n) => `https://review.example/${n}/${'x'.repeat(100)}`) }],
      ['message', { message: 'm'.repeat(900_000) }],
      ['long redirect', { redirectUris: [`https://review.example/${'y'.repeat(500_000)}`] }],
    ]) answers[name] = (await ask(dev, 'POST', `${root}/apps/${app.id}/versions`, body)).status;
    assert.ok(Object.values(answers).every((status) => status >= 400 && status < 500), JSON.stringify(answers));
    const draft = () => ask(dev, 'POST', `${root}/apps/${app.id}/versions`, {});
    const first = ok(await draft()).data.id;
    await pool.query(
      `INSERT INTO app_versions (id, handle, app_id, name, status, scopes, redirect_uris, webhook_api_version)
       SELECT CONCAT(id, '-', n), CONCAT(id, '-', n), app_id, name, status, scopes, redirect_uris, webhook_api_version
         FROM app_versions JOIN (SELECT a.n * 10 + b.n AS n FROM (${ten}) a JOIN (${ten}) b) numbers WHERE id = ? AND n < 97`, [first]);
    const last = await Promise.all(Array.from({ length: 6 }, draft));
    assert.deepEqual(last.map(({ status }) => status).sort(), [201, 201, 422, 422, 422, 422]);
    ok(await ask(dev, 'POST', `${root}/versions/${first}/release`, {}));
    ok(await draft());
  });

  test('somebody else’s app is as unknown as none', async () => {
    const app = await register('Private');
    const stranger = await signUp('stranger');
    const theirs = `/partners/${await partnerOf(stranger, 'Stranger')}`;
    for (const [method, path, body] of [
      ['GET', ''], ['GET', '/about'], ['GET', '/history'], ['GET', '/versions'], ['POST', '/secret', { version: 1 }],
      ['POST', '/distribution', { method: 'custom', version: 1 }], ['POST', '/navigation-icon', { svg: null }], ['POST', '/versions', { name: 'x' }],
      ['PATCH', '', { name: 'Taken', version: 1 }], ['GET', '/automation-tokens'], ['GET', '/functions'], ['GET', '/health'],
    ]) {
      const [real, none] = [await ask(stranger, method, `${theirs}/apps/${app.id}${path}`, body), await ask(stranger, method, `${theirs}/apps/no-such-app${path}`, body)];
      const said = (answer) => [answer.status, answer.reason, answer.status < 300 ? JSON.stringify(answer.data) : null];
      assert.deepEqual(said(real), said(none), `${method} ${path}`);
      assert.ok(real.status >= 400 || JSON.stringify(real.data).length < 200, `${method} ${path} ${JSON.stringify(real.data).slice(0, 200)}`);
      assert.ok((await ask(stranger, method, `${root}/apps/${app.id}${path}`, body)).status >= 403, `${method} ${path}`);
    }
  });
});

describe('leads and notices', { skip: SKIP, concurrency: 1 }, () => {
  test('are the partner’s own, and answered by operators alone', async () => {
    const [one, two] = [await signUp('leads-one'), await signUp('leads-two')];
    const [mine, theirs] = [await partnerOf(one, 'One'), await partnerOf(two, 'Two')];
    const lead = { kind: 'b2b', firstName: 'Ann', lastName: 'Lee', email: 'ann@buyer.test', businessName: 'Buyer', countryCode: 'US', opportunity: 'none' };
    const made = await ask(one, 'POST', `/partners/${mine}/distribution/leads`, lead);
    if (made.status === 403) return;
    ok(made);
    assert.deepEqual(ok(await ask(two, 'GET', `/partners/${theirs}/distribution/leads`)).data.nodes, []);
    for (const path of ['distribution/leads', 'distribution/referrals', 'distribution/figures', 'notifications']) {
      assert.ok((await ask(two, 'GET', `/partners/${mine}/${path}`)).status >= 403, path);
    }
    assert.equal((await ask(one, 'GET', '/platform/partner-leads')).status, 403);
    assert.equal((await ask(one, 'POST', `/platform/partner-leads/${made.data.id}/answer`, { accept: true })).status, 403);
    // The same person at once, ten times, is one lead.
    const again = await Promise.all(Array.from({ length: 10 }, () => ask(one, 'POST', `/partners/${mine}/distribution/leads`, { ...lead, email: 'twice@buyer.test' })));
    assert.equal(again.filter(({ status }) => status === 201).length, 1);
  });
});

describe('GET /auth/new-store', { skip: SKIP, concurrency: 1 }, () => {
  test('needs a person, and says nothing of a store they may only look into', async () => {
    assert.equal((await ask({}, 'GET', '/auth/new-store')).status, 401);
    const owner = await signUp('new-owner');
    const shop = await openStore(owner, 'Newshop');
    const clerk = await hire(owner, 'new-clerk', [shop], 'blog-author');
    assert.equal(ok(await ask(clerk, 'GET', '/auth/new-store')).data ?? null, null);
    assert.equal(ok(await ask(owner, 'GET', '/auth/new-store')).data.handle, `newshop-${run}`);
  });
});
