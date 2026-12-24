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
  const linkOf = async (id) =>
    (await rows('SELECT status, access_level, revoked_reason FROM partner_store_links WHERE id = ?', [id]))[0];
  const refused = ({ status, reason }) => [status, reason];
  const NOT_OFFERED = [403, 'partner.error.accessNotOffered'];

  test('is neither asked for nor given, and one given before opens nothing and can be removed', async (t) => {
    if (!api) return t.skip();
    const agency = await signUp('agency');
    const partnerId = await partner(agency, `Agency ${run}`);
    const own = await build(agency, partnerId, 'agency-own');
    assert.equal(own.status, 201, JSON.stringify(own));

    // By its address, by its id, and for one that does not exist: one answer.
    const { data: session } = await acme('GET', '/auth/session');
    const { handle } = session.stores.find((store) => store.id === US);
    for (const store of [{ storeHandle: handle }, { storeId: US }, { storeHandle: 'no-such-store' }]) {
      const answer = await agency('POST', `/partners/${partnerId}/stores`, { ...store, accessLevel: 'full' });
      assert.deepEqual(refused(answer), NOT_OFFERED);
    }
    assert.equal((await rows('SELECT id FROM partner_store_links WHERE partner_id = ?', [partnerId])).length, 1);

    // One of each, as the release before could leave them behind.
    const other = await partner(agency, `Second agency ${run}`);
    const [asked, given] = [`asked-${run}`, `given-${run}`];
    for (const [id, by, status] of [[asked, partnerId, 'pending'], [given, other, 'active']]) {
      await pool.query(
        `INSERT INTO partner_store_links (id, partner_id, store_id, status, access_level, permissions, created_by_partner, requested_at)
         VALUES (?, ?, ?, ?, 'full', '[]', 0, UTC_TIMESTAMP())`,
        [id, by, US, status],
      );
    }
    const decide = (id, body) => acme('POST', `/auth/partner-access/${id}/decide`, body);
    for (const id of [asked, given]) {
      assert.deepEqual(refused(await decide(id, { grant: true, accessLevel: 'full' })), NOT_OFFERED);
    }
    assert.deepEqual([(await linkOf(asked)).status, (await linkOf(given)).status], ['pending', 'active']);

    // Approved before, and still no way in. Their own store opens as it did.
    assert.equal((await agency('POST', '/auth/switch-store', { storeId: US })).status, 401);
    assert.equal((await agency('POST', '/auth/switch-store', { storeId: own.data.id })).status, 200);

    for (const id of [asked, given]) {
      assert.equal((await decide(id, { grant: false, reason: 'No longer needed' })).status, 200);
      assert.deepEqual({ ...(await linkOf(id)) }, { status: 'revoked', access_level: 'full', revoked_reason: 'No longer needed' });
    }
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
