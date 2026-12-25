/**
 * apps/api · tests/partner-store.e2e.test.mjs
 * A partner's stores belong to the partner, not to whoever employs its staff.
 *
 * Over HTTP, with the people who were able to do it: an author, an editor and
 * somebody who runs one store, all working in one company. Each could open a
 * partner account and get a store in that company, as its administrator.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { ROOT, skipNote } from './stack.mjs';

const US = 'seed-store-us';
const run = Date.now().toString(36);
const address = (name) => `${name}-${run}@builder.test`;

let api;
let pool;
let acme;
let company;

let signIn;
let signUp;
let hire;

const rows = async (sql, values) => (await pool.query(sql, values))[0];
const organizationOf = async (storeId) =>
  (await rows('SELECT organization_id AS id FROM stores WHERE id = ?', [storeId]))[0].id;
const idOf = async (name) => (await rows('SELECT id FROM users WHERE email = ?', [address(name)]))[0].id;
const partner = async (call, name) => {
  const made = await call('POST', '/partners', { name });
  assert.equal(made.status, 201, JSON.stringify(made));
  return made.data.id;
};
const build = (call, partnerId, handle) =>
  call('POST', '/stores', { partnerId, name: handle, handle: `${handle}-${run}`, type: 'development' });

/** Onto the team as the screen does it, then active: nothing accepts a seat yet. */
const enrol = async (owner, partnerId, name, role) => {
  const userId = await idOf(name);
  const { data } = await owner('POST', `/partners/${partnerId}/staff`, { userId, role });
  await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [data.id]);
  return data.id;
};

/** All that "Hand to client" ever wrote. */
const HANDED_OVER =
  "UPDATE partner_store_links SET created_by_partner = 0, status = 'pending', access_level = 'limited', permissions = '[]', decided_at = NULL WHERE store_id = ?";

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner store', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_builder', { MAIL_TRANSPORT: 'memory' });
  const crowd = people(api.url, run);
  ({ signIn, signUp } = crowd);
  hire = (name, roleId) => crowd.hire(acme, name, roleId, [US]);
  pool = await createMysqlPool(api.database);
  acme = await signIn('dev@acme.test');
  await acme('POST', '/auth/switch-store', { storeId: US });
  company = await organizationOf(US);
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('a store a partner builds', { concurrency: 1 }, () => {
  test('never lands in the company its builder works for', async (t) => {
    if (!api) return t.skip();
    const { data: staff } = await acme('GET', '/auth/organization/users');
    const preset = (key) => staff.roles.find((role) => role.preset === key).id;
    const { data: grants } = await acme('GET', '/auth/organization/roles');
    const manager = await acme('POST', '/auth/organization/roles', {
      name: `One store ${run}`,
      permissions: grants.grantable.map((entry) => entry.key ?? entry)
        .filter((key) => /^(store|files)\.|^content\.(read|manage|publish)$/.test(key) && grants.holding.includes(key)),
    });
    assert.equal(manager.status, 201, JSON.stringify(manager));

    for (const [name, roleId] of [
      ['author', preset('blog-author')], ['editor', preset('content-editor')], ['manager', manager.data.id],
    ]) {
      const person = await hire(name, roleId);
      assert.equal((await person('GET', '/auth/session')).data.organizationId, company);
      assert.equal((await person('POST', '/stores', { name, handle: `${name}-plain-${run}` })).status, 403);

      const made = await build(person, await partner(person, `Studio ${name}`), `${name}-dev`);
      assert.equal(made.status, 201, JSON.stringify(made));
      const own = await organizationOf(made.data.id);
      assert.notEqual(own, company, `${name} put a store in their employer's organisation`);

      const { data: seen } = await acme('GET', '/auth/organization/users');
      assert.ok(!seen.stores.some((store) => store.id === made.data.id));

      // Theirs to run, and it changes nothing about where they work.
      assert.equal((await person('POST', '/auth/switch-store', { storeId: made.data.id })).status, 200);
      assert.equal((await person('PATCH', '/auth/organization', { name: `Studio ${name} Ltd`, version: 1 })).status, 200);
      assert.equal((await person('POST', '/auth/switch-store', { storeId: US })).status, 200);
      assert.equal((await person('PATCH', '/auth/organization', { name: 'Mine now', version: 1 })).status, 403);
    }
    assert.equal((await rows('SELECT name FROM organizations WHERE id = ?', [company]))[0].name, 'Acme Group');
  });

  test('shares one organisation with the others, even when the first ones come at once', async (t) => {
    if (!api) return t.skip();
    const owner = await signUp('owner');
    const partnerId = await partner(owner, `Many at once ${run}`);
    const made = await Promise.all([1, 2, 3, 4, 5].map((n) => build(owner, partnerId, `once-${n}`)));
    assert.deepEqual(made.map((entry) => entry.status), [201, 201, 201, 201, 201], JSON.stringify(made));
    const homes = new Set(await Promise.all(made.map((entry) => organizationOf(entry.data.id))));
    assert.equal(homes.size, 1);
    assert.equal((await rows('SELECT id FROM organizations WHERE name = ?', [`Many at once ${run}`])).length, 1);
    assert.equal(
      (await rows('SELECT id FROM role_assignments WHERE organization_id = ? AND store_id IS NULL', [[...homes][0]])).length, 1,
    );
  });

  test('is made by an owner or administrator, opened by the owner, and closed to whoever leaves', async (t) => {
    if (!api) return t.skip();
    const owner = await signIn(address('owner'));
    const [{ id: partnerId }] = (await owner('GET', '/partners')).data;
    const [admin, member, stranger] = [await signUp('admin'), await signUp('member'), await signUp('stranger')];
    const seat = await enrol(owner, partnerId, 'admin', 'admin');
    await enrol(owner, partnerId, 'member', 'member');

    assert.deepEqual(
      await build(member, partnerId, 'by-member').then(({ status, reason }) => [status, reason]),
      [403, 'partner.error.createStore'],
    );
    assert.equal((await build(stranger, partnerId, 'by-stranger')).status, 403);

    const made = await build(admin, partnerId, 'by-admin');
    assert.equal(made.status, 201, JSON.stringify(made));
    for (const person of [owner, admin]) {
      assert.equal((await person('POST', '/auth/switch-store', { storeId: made.data.id })).status, 200);
    }
    assert.equal((await member('POST', '/auth/switch-store', { storeId: made.data.id })).status, 401);
    assert.equal((await admin('PATCH', '/auth/organization', { name: 'Taken', version: 1 })).status, 403);

    assert.equal((await owner('DELETE', `/partners/${partnerId}/staff/${seat}`)).status, 200);
    const back = await signIn(address('admin'));
    assert.equal((await back('POST', '/auth/switch-store', { storeId: made.data.id })).status, 401);
    assert.equal((await build(back, partnerId, 'after-leaving')).status, 403);

    await pool.query("UPDATE partners SET status = 'suspended' WHERE id = ?", [partnerId]);
    assert.equal((await build(owner, partnerId, 'suspended')).reason, 'partner.error.notActive');
  });

  test('is found by the security query when it was made in the old way', async (t) => {
    if (!api) return t.skip();
    const editor = await signIn(address('editor'));
    const [{ id: partnerId }] = (await editor('GET', '/partners')).data;
    const found = async () => {
      const connection = await pool.getConnection();
      try {
        const sql = readFileSync(join(ROOT, 'tools/security/stores-in-another-organisation.sql'), 'utf8');
        const all = [];
        for (const statement of sql.replace(/^--.*$/gm, '').split(';')) {
          if (statement.trim()) all.push(...[(await connection.query(statement))[0]].flat());
        }
        return all.filter((row) => /^[45]/.test(row.finding ?? ''));
      } finally {
        connection.release();
      }
    };
    assert.deepEqual(await found(), [], 'a store in the partner’s own organisation is not a finding');

    const store = (await build(editor, partnerId, 'old-way')).data.id;
    for (const table of ['stores', 'memberships', 'roles', 'role_assignments']) {
      await pool.query(`UPDATE ${table} SET organization_id = ? WHERE ${table === 'stores' ? 'id' : 'store_id'} = ?`, [company, store]);
    }
    const colleague = await idOf('author');
    await pool.query(
      "INSERT INTO memberships (id, organization_id, user_id, store_id, status, invited_by) VALUES (?, ?, ?, ?, 'active', ?)",
      [`seat-${run}`, company, colleague, store, await idOf('editor')],
    );
    const list = await found();
    assert.deepEqual(
      list.map((row) => [row.finding, row.store_id, row.opened_by ?? row.person, row.may_create]),
      [['4 partner store', store, address('editor'), 0], ['5 partner store seat', store, address('author'), undefined]],
    );
    // Handing it over to a client, as an earlier release did, does not hide it.
    await pool.query(HANDED_OVER, [store]);
    assert.equal((await found()).length, 2);
  });
});

describe('access to a client’s store', { concurrency: 1 }, () => {
  const refused = ({ status, reason }) => [status, reason];
  const linkOf = async (id) =>
    (await rows('SELECT status, access_level, confirmed_at FROM partner_store_links WHERE id = ?', [id]))[0];
  const decide = (id, body) => acme('POST', `/auth/partner-access/${id}/decide`, body);
  const enter = async (call) => (await call('POST', '/auth/switch-store', { storeId: US })).status;
  const RIGHTS = ['catalog.read', 'catalog.write', 'content.read'];
  let agency;
  let partnerId;
  let handle;
  let link;

  test('is asked for by name, with a list, by whoever may ask', async (t) => {
    if (!api) return t.skip();
    agency = await signUp('agency');
    partnerId = await partner(agency, `Agency ${run}`);
    const { data: session } = await acme('GET', '/auth/session');
    ({ handle } = session.stores.find((store) => store.id === US));
    const ask = (call, input) => call('POST', `/partners/${partnerId}/stores`, { storeHandle: handle, ...input });

    const { data: offered } = await agency('GET', `/partners/${partnerId}/requestable-permissions`);
    const keys = offered.map(({ key }) => key);
    assert.ok(RIGHTS.every((key) => keys.includes(key)));
    assert.deepEqual(keys.filter((key) => /^(organization|stores|partner|platform|finance|apps)\.|^store\.(staff|partners|billing|apps|webhooks)\./.test(key)), []);

    assert.deepEqual(refused(await ask(agency, { accessLevel: 'full' })), [422, 'partner.error.chooseRights']);
    assert.deepEqual(refused(await ask(agency, { permissions: ['store.staff.manage'] })), [422, 'partner.error.neverGiven']);
    assert.deepEqual(refused(await ask(agency, { storeHandle: 'no-such-store', permissions: RIGHTS })), [422, 'partner.error.noSuchStore']);

    const [member, stranger] = [await signUp('agency-member'), await signUp('agency-stranger')];
    await enrol(agency, partnerId, 'agency-member', 'member');
    assert.deepEqual(refused(await ask(member, { permissions: RIGHTS })), [403, 'partner.error.roleCannot']);
    assert.equal((await ask(stranger, { permissions: RIGHTS })).status, 403);
    assert.equal((await stranger('GET', `/partners/${partnerId}/requestable-permissions`)).status, 403);

    const made = await ask(agency, { permissions: RIGHTS });
    assert.equal(made.status, 201, JSON.stringify(made));
    link = made.data.id;
    assert.deepEqual(refused(await ask(agency, { permissions: RIGHTS })), [409, 'partner.error.asked']);
    assert.equal(await enter(agency), 401, 'asking opens nothing');
  });

  test('is given by somebody of the store, no further than they reach themselves', async (t) => {
    if (!api) return t.skip();
    const [asked] = (await acme('GET', '/auth/partner-access')).data.filter(({ id }) => id === link);
    assert.deepEqual([asked.status, asked.confirmed, asked.permissions], ['pending', false, ['store.read', ...RIGHTS]], 'opening the admin comes with it');

    assert.deepEqual(refused(await decide(link, { grant: true, accessLevel: 'full' })), [422, 'partner.error.chooseRights']);
    for (const key of ['store.staff.manage', 'store.partners.manage', 'organization.manage']) {
      assert.deepEqual(refused(await decide(link, { grant: true, permissions: [...RIGHTS, key] })), [422, 'partner.error.neverGiven']);
    }
    // Somebody who runs partners and no more than reads products.
    const role = await acme('POST', '/auth/organization/roles', {
      name: `Partners only ${run}`, permissions: ['store.read', 'store.partners.manage', 'catalog.read'],
    });
    assert.equal(role.status, 201, JSON.stringify(role));
    const doorman = await hire('doorman', role.data.id);
    await doorman('POST', '/auth/switch-store', { storeId: US });
    assert.deepEqual(
      refused(await doorman('POST', `/auth/partner-access/${link}/decide`, { grant: true })), [403, 'partner.error.notYours'],
    );
    assert.equal((await linkOf(link)).status, 'pending');
    // Another store cannot answer, whatever it holds.
    const other = await signUp('other-owner');
    const { data: elsewhere } = await other('POST', '/stores', { name: 'Else', handle: `else-${run}`, type: 'live' });
    await other('POST', '/auth/switch-store', { storeId: elsewhere.id });
    assert.notEqual((await other('POST', `/auth/partner-access/${link}/decide`, { grant: true })).status, 200);

    const given = await decide(link, { grant: true, permissions: RIGHTS });
    assert.equal(given.status, 200, JSON.stringify(given));
    assert.equal(await enter(agency), 200);
    const { data: seen } = await agency('GET', '/auth/session');
    assert.deepEqual(RIGHTS.filter((key) => !seen.permissions.includes(key)), []);
    assert.ok(seen.stores.some(({ id }) => id === US));
    assert.equal((await agency('GET', '/catalog/products')).status, 200);
    for (const [method, path, body] of [
      ['GET', '/auth/partner-access'], ['GET', '/auth/organization/users'], ['PATCH', '/auth/organization', { name: 'Theirs', version: 1 }],
      ['POST', `/auth/partner-access/${link}/decide`, { grant: true, permissions: RIGHTS }],
    ]) assert.equal((await agency(method, path, body)).status, 403, `${method} ${path}`);

    // What they do is in the store's history under their name.
    const product = await agency('POST', '/catalog/products', { title: `By the agency ${run}`, price: { amount: '1.00', currency: 'USD' } });
    assert.equal(product.status, 201, JSON.stringify(product));
    const history = await acme('GET', `/catalog/products/${product.data.id}/history`);
    assert.match(JSON.stringify(history.data), /agency Builder/);
    // A store of their own is their own, whichever store is open.
    const { data: theirOwn } = await agency('POST', '/stores', { name: 'x', handle: `theirs-${run}`, type: 'live' });
    assert.notEqual(await organizationOf(theirOwn.id), company);

    // A member of the partner reads, and changes nothing.
    const member = await signIn(address('agency-member'));
    assert.equal(await enter(member), 200);
    const theirs = (await member('GET', '/auth/session')).data.permissions;
    assert.ok(theirs.includes('catalog.read') && !theirs.includes('catalog.write'));
  });

  test('has a page for its partner, and for nobody else', async (t) => {
    if (!api) return t.skip();
    const page = await agency('GET', `/partners/${partnerId}/stores/${US}`);
    assert.equal(page.status, 200, JSON.stringify(page));
    assert.deepEqual([page.data.status, page.data.confirmed, page.data.mayEnter], ['active', true, true]);
    // Whom to write to, and since when, is the client's own.
    assert.deepEqual([page.data.email, page.data.country, page.data.createdAt], [null, null, null]);
    const other = await signUp('other-agency');
    const second = await partner(other, `Other agency ${run}`);
    assert.equal((await other('GET', `/partners/${second}/stores/${US}`)).status, 404);
    assert.equal((await other('GET', `/partners/${partnerId}/stores/${US}`)).status, 403);
    assert.equal((await other('DELETE', `/partners/${partnerId}/stores/${US}/access`)).status, 403);
    const member = await signIn(address('agency-member'));
    assert.deepEqual(refused(await member('DELETE', `/partners/${partnerId}/stores/${US}/access`)), [403, 'partner.error.roleCannot']);
  });

  test('changes and ends at once', async (t) => {
    if (!api) return t.skip();
    const reads = async (call) => (await call('GET', '/catalog/products')).status;
    assert.equal(await reads(agency), 200);
    assert.equal((await decide(link, { grant: true, permissions: ['content.read'] })).status, 200);
    assert.notEqual(await reads(agency), 200, 'the open session is over');
    agency = await signIn(address('agency'));
    assert.equal(await enter(agency), 200);
    assert.equal(await reads(agency), 403);

    // Even a session nobody ended reads the record afresh.
    await pool.query("UPDATE partner_store_links SET status = 'paused', confirmed_at = NULL WHERE id = ?", [link]);
    assert.equal(await enter(agency), 401);
    // "Let back in" by whoever keeps the account is no approval by the store.
    await pool.query("UPDATE partner_store_links SET status = 'active' WHERE id = ?", [link]);
    assert.equal(await enter(agency), 401);
    assert.equal((await decide(link, { grant: true, permissions: ['content.read'] })).status, 200);
    agency = await signIn(address('agency'));
    assert.equal(await enter(agency), 200);

    assert.equal((await decide(link, { grant: false, reason: 'Done' })).status, 200);
    agency = await signIn(address('agency'));
    assert.equal(await enter(agency), 401);
    const again = () => agency('POST', `/partners/${partnerId}/stores`, { storeHandle: handle, permissions: ['content.read'] });
    assert.deepEqual(refused(await again()), [409, 'partner.error.askedNo']);
    assert.equal((await acme('POST', `/auth/partner-access/${link}/ask-again`)).status, 200);
    const anew = await again();
    assert.equal(anew.status, 201, JSON.stringify(anew));
    assert.notEqual(anew.data.id, link);
    assert.equal(await enter(agency), 401, 'the old approval did not come back');

    // They may give it up themselves, before or after the answer.
    assert.equal((await decide(anew.data.id, { grant: true, permissions: ['content.read'] })).status, 200);
    agency = await signIn(address('agency'));
    assert.equal(await enter(agency), 200);
    assert.equal((await agency('DELETE', `/partners/${partnerId}/stores/${US}/access`)).status, 200);
    assert.equal((await agency('GET', '/auth/session')).data.storeId, null, 'still signed in, and out of the store');
    assert.equal(await enter(agency), 401);
    assert.equal((await again()).status, 201);
  });

  test('given before there was a limit opens nothing until it is given again', async (t) => {
    if (!api) return t.skip();
    const other = await signIn(address('other-agency'));
    const [{ id: second }] = (await other('GET', '/partners')).data;
    const old = `given-${run}`;
    await pool.query(
      `INSERT INTO partner_store_links (id, partner_id, store_id, status, access_level, permissions, created_by_partner, requested_at)
       VALUES (?, ?, ?, 'active', 'full', '[]', 0, UTC_TIMESTAMP())`,
      [old, second, US],
    );
    assert.equal(await enter(other), 401);
    const [shown] = (await acme('GET', '/auth/partner-access')).data.filter(({ id }) => id === old);
    assert.deepEqual([shown.status, shown.confirmed], ['active', false]);
    assert.equal((await decide(old, { grant: true, accessLevel: 'limited', permissions: ['content.read'] })).status, 200);
    assert.equal(await enter(await signIn(address('other-agency'))), 200);
  });

  test('ends for whoever leaves the partner', async (t) => {
    if (!api) return t.skip();
    const owner = await signIn(address('other-agency'));
    const [{ id: second }] = (await owner('GET', '/partners')).data;
    const seat = await enrol(owner, second, 'agency-stranger', 'admin');
    const helper = await signIn(address('agency-stranger'));
    assert.equal(await enter(helper), 200);
    assert.equal((await owner('DELETE', `/partners/${second}/staff/${seat}`)).status, 200);
    assert.equal(await enter(await signIn(address('agency-stranger'))), 401);
  });
});

describe('a store handed to a client', { concurrency: 1 }, () => {
  test('cannot be handed over now, and one from before is the partner’s again', async (t) => {
    if (!api) return t.skip();
    const maker = await signUp('maker');
    const partnerId = await partner(maker, `Maker ${run}`);
    const { id: store } = (await build(maker, partnerId, 'handed')).data;
    const listed = async () => {
      const { data } = await maker('GET', `/partners/${partnerId}/stores`);
      return data.map(({ storeId, status, createdByPartner, accessLevel }) => [storeId, status, createdByPartner, accessLevel]);
    };
    const theirs = [[store, 'active', true, 'full']];
    assert.deepEqual(await listed(), theirs);
    const record = async () => (await rows('SELECT * FROM partner_store_links WHERE store_id = ?', [store]))[0];

    const written = await record();
    const refused = await maker('POST', `/partners/${partnerId}/stores/${store}/transfer`);
    assert.deepEqual([refused.status, refused.reason], [403, 'partner.error.handoverNotOffered']);
    assert.deepEqual(await record(), written);

    await pool.query(HANDED_OVER, [store]);
    const old = await record();
    assert.deepEqual(await listed(), theirs);
    assert.equal((await maker('POST', '/auth/switch-store', { storeId: store })).status, 200);
    const [shown] = (await maker('GET', '/auth/partner-access')).data;
    assert.deepEqual([shown.status, shown.createdByPartner, shown.partnerOwnsStore], ['active', true, true]);
    assert.deepEqual(await record(), old, 'what was written stays');

    // The release that wrote such records gave its people no role over the
    // organisation. The store opens for them all the same, so it is listed.
    const [{ user_id: owner }] = await rows('SELECT user_id FROM memberships WHERE store_id = ?', [store]);
    await pool.query('DELETE FROM role_assignments WHERE user_id = ? AND store_id IS NULL', [owner]);
    const enters = async () => (await maker('POST', '/auth/switch-store', { storeId: store })).status;
    assert.equal(await enters(), 200);
    assert.deepEqual(await listed(), theirs);
    const [still] = (await maker('GET', '/auth/partner-access')).data;
    assert.deepEqual([still.status, still.partnerOwnsStore], ['active', true]);

    // Where the door is closed, or somebody else let them in, it is not theirs.
    const asked = [[store, 'pending', false, 'limited']];
    await pool.query('UPDATE memberships SET invited_by = ? WHERE store_id = ?', ['seed-user', store]);
    assert.equal(await enters(), 200);
    assert.deepEqual(await listed(), asked);
    await pool.query("UPDATE memberships SET invited_by = NULL, status = 'revoked' WHERE store_id = ?", [store]);
    assert.equal(await enters(), 401);
    assert.deepEqual(await listed(), asked);
    await pool.query("UPDATE memberships SET status = 'active' WHERE store_id = ?", [store]);
    assert.deepEqual(await listed(), theirs);

    // The same record in a client's store is not theirs.
    await pool.query('UPDATE partner_store_links SET store_id = ? WHERE store_id = ?', [US, store]);
    assert.deepEqual(await listed(), [[US, 'pending', false, 'limited']]);
  });
});

describe('the first language of a store', { concurrency: 1 }, () => {
  test('is the one its owner signed up in, English for one there is not, and can be changed', async (t) => {
    if (!api) return t.skip();
    // What the sign-up sends; Spanish is refused there, and the account stays English.
    for (const [spoken, saved, starts] of [['en', 200, 'en-US'], ['fr', 200, 'fr-FR'], ['es', 422, 'en-US']]) {
      const person = await signUp(`speaks-${spoken}`);
      assert.equal((await person('PATCH', '/auth/me', { locale: spoken })).status, saved);
      const made = await person('POST', '/stores', { name: 'Notes', handle: `notes-${spoken}-${run}`, type: 'live' });
      assert.equal(made.status, 201, JSON.stringify(made));
      assert.equal((await person('POST', '/auth/switch-store', { storeId: made.data.id })).status, 200);
      const profile = async () => (await person('GET', '/auth/store-profile')).data;
      assert.equal((await profile()).defaultLocale, starts, spoken);
      const labels = (await rows('SELECT items FROM menus WHERE store_id = ? ORDER BY handle', [made.data.id]))
        .flatMap(({ items }) => (typeof items === 'string' ? JSON.parse(items) : items).map((item) => item.title));
      assert.deepEqual(labels, spoken === 'fr' ? ['Recherche', 'Accueil', 'Blog'] : ['Search', 'Home', 'Blog'], spoken);
      assert.equal((await person('PATCH', '/auth/store-profile', { defaultLocale: 'de-DE' })).status, 200);
      assert.equal((await profile()).defaultLocale, 'de-DE');
    }
  });
});
