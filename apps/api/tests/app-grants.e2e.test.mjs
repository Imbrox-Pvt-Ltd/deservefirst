/**
 * apps/api · tests/app-grants.e2e.test.mjs
 * Nobody gives an app more than they hold themselves, and a personal token is
 * never worth more than its person.
 *
 * With real apps, real roles and real tokens: whoever holds `store.apps.manage`
 * alone could install an app of their own and do through it what they may not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { inviteWith } from './colleagues.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;
const APPS = ['store.read', 'store.apps.manage'];

let api;
let ask;
let owner;
let partnerId;
let pool;
let made = 0;

const agreed = async (asked) => {
  const answer = await asked;
  assert.ok(answer.status < 300, `${answer.status} ${JSON.stringify(answer.errors)}`);
  return answer.data;
};
const ok = (call, method, path, body) => agreed(call(method, path, body));
const refusal = ({ status, errors: [first] = [] }) => ({ status, reason: first?.reason, permission: first?.params?.permission });
const refused = (permission) => ({ status: 403, reason: 'apps.error.rightNotYours', permission });
const lacks = (permission) => ({ status: 403, reason: 'access.denied.permissionMissing', permission });

async function roleWith(permissions) {
  const role = await ok(owner.admin, 'POST', '/auth/organization/roles', { name: `Apps ${run} ${++made}`, permissions });
  const save = (now) => ok(owner.admin, 'POST', `/auth/organization/roles/${role.id}`, { name: role.name, permissions: now });
  return { ...role, save };
}
/** Somebody with this role in the first store. */
async function hire(role, storeId = US) {
  const invited = await inviteWith(owner.admin, role.id, {
    ask: (method, path, body, call) => ok(call, method, path, body), storeId, run, as: `apps-${++made}`,
  });
  const { admin } = await merchantOf(ask, { ...invited, storeId });
  return Object.assign(admin, { userId: (await ok(admin, 'GET', '/auth/session')).userId });
}
async function newApp(scopes) {
  const handle = `grants-${run}-${++made}`;
  const redirectUri = `https://${handle}.example/callback`;
  const app = await ok(owner.admin, 'POST', `/partners/${partnerId}/apps`, {
    name: handle, handle, appUrl: `https://${handle}.example`, redirectUris: [redirectUri], requestedScopes: scopes, distribution: 'public',
  });
  await ok(owner.admin, 'PATCH', `/partners/${partnerId}/apps/${app.id}`, { status: 'published', version: app.version });
  return { ...app, redirectUri };
}
const consent = (call, app, scopes) =>
  call('GET', `/oauth/authorize?client_id=${app.clientId}&redirect_uri=${encodeURIComponent(app.redirectUri)}&scope=${scopes.join(',')}`);
const approve = (call, app, scopes, tokenType = 'offline') =>
  call('POST', '/oauth/authorize', { clientId: app.clientId, redirectUri: app.redirectUri, scopes, tokenType });
const send = async (method, path, { body, token } = {}) => {
  const response = await fetch(`${api.url}/2026-01${path}`, {
    method,
    headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: response.status, ...(await response.json()) };
};
const exchange = (app, { code }) =>
  send('POST', '/oauth/token', { body: { client_id: app.clientId, client_secret: app.clientSecret, code, redirect_uri: app.redirectUri } });
/** Installed by this person, and calling with the token that gave. */
async function installedBy(call, app, scopes, tokenType) {
  const issued = await exchange(app, await agreed(approve(call, app, scopes, tokenType)));
  assert.equal(issued.status, 200, JSON.stringify(issued));
  return (method, path, body) => send(method, path, { body, token: issued.access_token });
}
const readPages = (caller) => caller('GET', '/content/pages?limit=1');
const writePage = (caller) => caller('POST', '/content/pages', { title: `By an app ${run} ${++made}` });

before(async () => {
  if (skip) return;
  api = await startOwnApi('_appgrants', { MAIL_TRANSPORT: 'memory' });
  ask = askerOf(api);
  pool = await createMysqlPool(api.database, 1);
  owner = await merchantOf(ask, { storeId: US });
  partnerId = (await ok(owner.admin, 'GET', '/partners'))[0]?.id
    ?? (await ok(owner.admin, 'POST', '/partners', { name: 'Grants Partner', payoutCurrency: 'USD' })).id;
});
after(async () => {
  await api?.stop();
  await pool?.end();
});

test('managing apps is not enough to give one what you do not hold, now or later', { skip }, async () => {
  const person = await hire(await roleWith([...APPS, 'content.read']));
  const app = await newApp(['read_content', 'write_content']);

  const shown = await agreed(consent(person, app, ['read_content', 'write_content']));
  assert.deepEqual(shown.rightsMissing, ['content.manage', 'content.publish'], 'the screen says which right is missing');
  assert.deepEqual(refusal(await approve(person, app, ['read_content', 'write_content'])), refused('content.manage'));
  assert.deepEqual(refusal(await approve(person, app, [])), refused('content.manage'), 'asking for nothing means everything');
  const installed = async () =>
    (await ok(owner.admin, 'GET', '/apps/installations')).find(({ appId }) => appId === app.id)?.grantedScopes;
  assert.equal(await installed(), undefined, 'a refusal installs nothing');

  const call = await installedBy(person, app, ['read_content']);
  assert.equal((await readPages(call)).status, 200);
  assert.deepEqual(refusal(await writePage(call)), lacks('content.manage'));

  assert.deepEqual(refusal(await approve(person, app, ['read_content', 'write_content'])), refused('content.manage'));
  assert.deepEqual(await installed(), ['read_content'], 'nor when it asks for more');
  assert.deepEqual((await agreed(consent(owner.admin, app, ['write_content']))).rightsMissing, []);
  assert.equal((await writePage(await installedBy(owner.admin, app, ['read_content', 'write_content']))).status, 201);
});

test('what somebody holds in another store does not count here', { skip }, async () => {
  const person = await hire(await roleWith(APPS));
  await ok(owner.admin, 'POST', `/auth/organization/members/${person.userId}/access`, {
    roleId: (await roleWith([...APPS, 'content.read'])).id, storeIds: [IN],
  });
  const app = await newApp(['read_content']);
  assert.deepEqual(refusal(await approve(person, app, ['read_content'])), refused('content.read'));
  await ok(person, 'POST', '/auth/switch-store', { storeId: IN });
  assert.equal((await approve(person, app, ['read_content'])).status, 200);
});

test('a code is worth nothing once whoever approved lost the right, and works when it is back', { skip }, async () => {
  const role = await roleWith([...APPS, 'content.read']);
  const person = await hire(role);
  const app = await newApp(['read_content']);
  const approved = await agreed(approve(person, app, ['read_content']));

  await role.save(APPS);
  const late = await exchange(app, approved);
  assert.equal(late.status, 400);
  assert.equal(late.errors[0].code, 'invalid_grant');
  assert.match(late.errors[0].detail, /content\.read/);

  await role.save([...APPS, 'content.read']);
  assert.equal((await exchange(app, approved)).status, 200);
});

test('a personal token follows its person; a lasting one belongs to the store', { skip }, async () => {
  const both = ['read_content', 'write_content'];
  const full = [...APPS, 'content.read', 'content.manage', 'content.publish'];
  const role = await roleWith(full);
  const person = await hire(role);
  const [personal, lasting] = [await newApp(both), await newApp(both)];
  const online = await installedBy(person, personal, both, 'online');
  const offline = await installedBy(person, lasting, both, 'offline');
  assert.equal((await writePage(online)).status, 201);

  await role.save([...APPS, 'content.read']);
  assert.deepEqual(refusal(await writePage(online)), lacks('content.manage'));
  assert.equal((await readPages(online)).status, 200, 'what is left still works');
  assert.equal((await writePage(offline)).status, 201);

  await role.save(full);
  assert.equal((await writePage(online)).status, 201, 'and it is back with the right');

  const account = (status) => pool.query('UPDATE users SET status = ? WHERE id = ?', [status, person.userId]);
  await account('suspended');
  assert.deepEqual(refusal(await readPages(online)), lacks('store.read'), 'suspended');
  await account('active');

  await ok(owner.admin, 'POST', `/auth/organization/members/${person.userId}/remove`, {});
  for (const [method, path] of [
    ['GET', '/content/pages?limit=1'], ['GET', '/apps/installations/self/webhooks'], ['DELETE', '/apps/installations/self'],
  ]) {
    // Ended with the person's sessions, and not only without rights.
    assert.equal((await online(method, path)).status, 401, path);
  }
  assert.equal((await writePage(offline)).status, 201);
});
