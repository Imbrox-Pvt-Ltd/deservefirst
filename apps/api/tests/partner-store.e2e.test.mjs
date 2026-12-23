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
import { ROOT, skipNote } from './stack.mjs';

const US = 'seed-store-us';
const PASSWORD = 'a-perfectly-fine-passphrase';
const run = Date.now().toString(36);
const address = (name) => `${name}-${run}@builder.test`;

let api;
let pool;
let acme;
let company;

const ask = async (cookie, method, path, body) => {
  const response = await fetch(`${api.url}/2026-01${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  if (response.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    return ask(cookie, method, path, body);
  }
  const { data, errors } = await response.json();
  return {
    status: response.status,
    data,
    reason: errors?.[0]?.reason,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};
const as = (cookie) => (method, path, body) => ask(cookie, method, path, body);
const signIn = async (email) => {
  const answer = await ask(null, 'POST', '/auth/login', { email, password: PASSWORD });
  assert.ok(answer.cookie, JSON.stringify(answer));
  return as(answer.cookie);
};
const signUp = async (name) => {
  const { data } = await ask(null, 'POST', '/auth/login', { email: address(name), intent: 'signup' });
  const made = await ask(null, 'POST', '/auth/login', {
    rid: data.rid, newPassword: PASSWORD, firstName: name, lastName: 'Builder',
  });
  assert.ok(made.cookie, JSON.stringify(made));
  return as(made.cookie);
};

/** A colleague at Acme, in one store, through the invitation they would get. */
const hire = async (name, roleId) => {
  const email = address(name);
  const invited = await acme('POST', '/auth/organization/invitations', { email, roleId, storeIds: [US] });
  assert.equal(invited.status, 201, JSON.stringify(invited));
  const { data } = await acme('GET', '/dev/mail?limit=100');
  const letter = data.messages.find((message) => JSON.stringify(message.to).includes(email));
  const token = /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(letter))[1];
  const accepted = await ask(null, 'POST', '/auth/invitations/accept', {
    token, password: PASSWORD, firstName: name, lastName: 'Builder',
  });
  assert.equal(accepted.status, 200, JSON.stringify(accepted));
  return signIn(email);
};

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

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner store', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_builder', { MAIL_TRANSPORT: 'memory' });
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
    // Handing it over to a client does not hide it.
    assert.equal((await editor('POST', `/partners/${partnerId}/stores/${store}/transfer`)).status, 200);
    assert.equal((await found()).length, 2);
  });
});
