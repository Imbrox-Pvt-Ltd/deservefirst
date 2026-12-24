/**
 * apps/api · tests/organization-owner.e2e.test.mjs
 * Whoever creates an organisation owns it, and owns nothing else.
 *
 * Over HTTP, from the sign-up form's own requests. The seed gave its owner the
 * owner role by hand, so every suite that signs in as them passed while nobody
 * who signed up could open a second store or define a content type.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { grantOwners } from '../../../tools/platform-cli/src/grant-owners.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

const US = 'seed-store-us';
const PASSWORD = 'a-perfectly-fine-passphrase';
const run = Date.now().toString(36);
const address = (name) => `${name}-${run}@founder.test`;

let api;
let pool;
let acme;

const ask = async (cookie, method, path, body) => {
  const response = await fetch(`${api.url}/2026-01${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return {
    status: response.status,
    data: (await response.json()).data,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};

const as = (cookie) => (method, path, body) => ask(cookie, method, path, body);
const signIn = async (email) => {
  const answer = await ask(null, 'POST', '/auth/login', { email, password: PASSWORD });
  assert.ok(answer.cookie, `could not sign in as ${email}: ${JSON.stringify(answer)}`);
  return as(answer.cookie);
};

const signUp = async (name) => {
  const { data } = await ask(null, 'POST', '/auth/login', { email: address(name), intent: 'signup' });
  const made = await ask(null, 'POST', '/auth/login', {
    rid: data.rid, newPassword: PASSWORD, firstName: 'Mina', lastName: 'Founder',
  });
  assert.ok(made.cookie, JSON.stringify([data, made]));
  return as(made.cookie);
};

const openStore = async (call, handle) => {
  const made = await call('POST', '/stores', { name: handle, handle: `${handle}-${run}`, type: 'live' });
  assert.equal(made.status, 201, JSON.stringify(made));
  assert.equal((await call('POST', '/auth/switch-store', { storeId: made.data.id })).status, 200);
  return made.data.id;
};

const define = (call, type) =>
  call('POST', '/content/metaobject-definitions', {
    type: `${type}_${run}`, name: type, fields: [{ key: 'full_name', name: 'Full name', type: 'single_line_text', required: true }],
  });

const rows = async (sql, values) => (await pool.query(sql, values))[0];
const organizationOf = async (storeId) =>
  (await rows('SELECT organization_id AS id FROM stores WHERE id = ?', [storeId]))[0].id;
const organizationRoles = (email) =>
  rows(
    `SELECT ra.organization_id AS organization, r.name FROM role_assignments ra
       JOIN roles r ON r.id = ra.role_id JOIN users u ON u.id = ra.user_id
      WHERE u.email = ? AND ra.store_id IS NULL`,
    [email],
  );

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('organization owner', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_founder', { MAIL_TRANSPORT: 'memory' });
  pool = await createMysqlPool(api.database);
  acme = await signIn('dev@acme.test');
  await acme('POST', '/auth/switch-store', { storeId: US });
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('whoever creates an organisation', { concurrency: 1 }, () => {
  test('owns it: everything the seeded owner may do, a content type and a second store', async (t) => {
    if (!api) return t.skip();
    const founder = await signUp('mina');
    const store = await openStore(founder, 'mina');

    const { data: me } = await founder('GET', '/auth/session');
    const { data: seeded } = await acme('GET', '/auth/session');
    // The seed also hands out what only a partner may hold; a founder gets none.
    const missing = seeded.permissions.filter((key) => !me.permissions.includes(key));
    assert.deepEqual(missing.filter((key) => /^(organization|stores|store|content|customers)\./.test(key)), []);
    assert.ok(!me.permissions.some((key) => /^(platform|partner)\./.test(key)), me.permissions.join());

    const definition = await define(founder, 'author');
    assert.equal(definition.status, 201, JSON.stringify(definition));
    const entry = await founder('POST', '/content/metaobjects', {
      definitionId: definition.data.id, values: { full_name: 'Mina Founder' },
    });
    assert.equal(entry.status, 201, JSON.stringify(entry));

    const second = await openStore(founder, 'mina-two');
    assert.equal(await organizationOf(second), await organizationOf(store));
    assert.equal((await organizationRoles(address('mina'))).length, 1, 'a second store founds nothing');
  });

  test('gets nothing in another organisation, not even as an invited author there', async (t) => {
    if (!api) return t.skip();
    const email = address('ravi');
    const founder = await signUp('ravi');
    const own = await openStore(founder, 'ravi');
    assert.equal((await founder('POST', '/auth/switch-store', { storeId: US })).status >= 400, true);
    assert.equal((await organizationRoles(email)).length, 1);

    const { data: staff } = await acme('GET', '/auth/organization/users');
    const role = staff.roles.find((entry) => entry.preset === 'blog-author');
    assert.equal((await acme('POST', '/auth/organization/invitations', { email, roleId: role.id, storeIds: [US] })).status, 201);
    const { data: mail } = await acme('GET', '/dev/mail?limit=100');
    const token = /token=([A-Za-z0-9_-]+)/.exec(
      JSON.stringify(mail.messages.find((message) => JSON.stringify(message.to).includes(email) && /invitation/.test(JSON.stringify(message)))),
    )[1];
    // The address was never confirmed, so whoever reads its mail decides about the account.
    const accepted = await ask(null, 'POST', '/auth/invitations/accept', { token, password: PASSWORD, choice: 'keep' });
    assert.equal(accepted.status, 200);

    const guest = await signIn(email);
    assert.equal((await guest('POST', '/auth/switch-store', { storeId: US })).status, 200);
    assert.deepEqual([...(await guest('GET', '/auth/session')).data.permissions].sort(), [
      // The three narrower ones come with the right to content, and nothing to publish with.
      'content.entries.manage', 'content.entries.read', 'content.manage', 'content.read', 'content.types.read',
      'files.read', 'files.write', 'store.read',
    ]);
    assert.equal((await define(guest, 'intruder')).status, 403);
    assert.equal((await guest('PATCH', '/auth/organization', { name: 'Mine now' })).status, 403);
    assert.equal((await guest('POST', '/stores', { name: 'x', handle: `x-${run}`, type: 'live' })).status, 403);
    assert.equal((await acme('GET', '/auth/organization')).data.name, 'Acme Group');

    assert.equal((await guest('POST', '/auth/switch-store', { storeId: own })).status, 200);
    assert.equal((await define(guest, 'still_mine')).status, 201);
  });

  test('is made owner afterwards by the command, which reports first and widens nobody else', async (t) => {
    if (!api) return t.skip();
    const early = await signUp('early');
    const store = await openStore(early, 'early');
    const organization = await organizationOf(store);
    // As every sign-up was left before this.
    await pool.query('DELETE FROM role_assignments WHERE organization_id = ? AND store_id IS NULL', [organization]);
    await pool.query('DELETE FROM roles WHERE organization_id = ? AND store_id IS NULL', [organization]);
    assert.equal((await define(early, 'too_soon')).status, 403);
    const before = await rows('SELECT id FROM role_assignments ORDER BY id', []);

    const report = await grantOwners(ROOT, { url: api.database });
    assert.deepEqual(report.granted.filter((entry) => entry.id === organization).map((entry) => entry.email), [address('early')]);
    assert.ok(report.skipped.some((entry) => entry.name === 'Acme Group'));
    assert.deepEqual(await rows('SELECT id FROM role_assignments ORDER BY id', []), before, 'a report writes nothing');

    const done = await grantOwners(ROOT, { url: api.database, write: true });
    assert.deepEqual(done.granted, report.granted);
    assert.equal((await rows('SELECT id FROM role_assignments', [])).length, before.length + done.granted.length);
    assert.equal((await define(early, 'at_last')).status, 201);
    assert.deepEqual((await grantOwners(ROOT, { url: api.database, write: true })).granted, [], 'a second run finds nobody');
  });
});
