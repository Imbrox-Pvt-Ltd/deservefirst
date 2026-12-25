/**
 * apps/api · tests/partner-apps.e2e.test.mjs
 * An app as its developers see it: its versions, how it reaches merchants, and
 * a secret that is shown once.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const run = Date.now().toString(36);
const BACK = 'https://app.example/callback';
const refused = ({ status, reason }) => [status, reason];

let api;
let pool;
let crowd;
let owner;
let member;
let stranger;
let partnerId;
let appId;
let clientId;
let secret;
const at = (path = '') => `/partners/${partnerId}/apps/${appId}${path}`;
const detail = async () => (await owner('GET', at())).data;

const token = (body) => fetch(`${api.url}/2026-01/oauth/token`, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}).then(async (response) => ({ status: response.status, text: (await response.json()).errors[0].detail }));

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('partner apps', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_devapps', { MAIL_TRANSPORT: 'memory' });
  pool = await createMysqlPool(api.database);
  crowd = people(api.url, run);
  owner = await crowd.signUp('maker');
  partnerId = (await owner('POST', '/partners', { name: `Maker ${run}` })).data.id;
  member = await crowd.signUp('helper');
  const [[{ id }]] = await pool.query('SELECT id FROM users WHERE email = ?', [crowd.address('helper')]);
  const { data } = await owner('POST', `/partners/${partnerId}/staff`, { userId: id, role: 'member' });
  await pool.query("UPDATE partner_staff SET status = 'active' WHERE id = ?", [data.id]);
  stranger = await crowd.signUp('stranger');
  await stranger('POST', '/partners', { name: `Stranger ${run}` });

  const made = await owner('POST', `/partners/${partnerId}/apps`, {
    name: 'Notes', handle: `notes-${run}`, redirectUris: [BACK], requestedScopes: ['read_products'],
  });
  assert.equal(made.status, 201, JSON.stringify(made));
  ({ id: appId, clientId, clientSecret: secret } = made.data);
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('an app, for the organization that builds it', { concurrency: 1 }, () => {
  test('is closed to another organization, and read only for a seat without the right', async (t) => {
    if (!api) return t.skip();
    const { data: draft } = await owner('POST', at('/versions'), { name: 'first' });
    const { version } = await detail();
    const calls = [
      ['GET', at()], ['GET', at(`/versions/${draft.id}`)], ['POST', at('/secret'), { version }],
      ['POST', at('/distribution'), { method: 'public', version }], ['POST', at('/versions'), {}],
      ['PATCH', `/partners/${partnerId}/versions/${draft.id}`, { name: 'theirs' }],
      ['POST', `/partners/${partnerId}/versions/${draft.id}/release`], ['PATCH', at(), { name: 'theirs', version }],
    ];
    const [{ id: own }] = (await stranger('GET', '/partners')).data;
    for (const [method, path, body] of calls) {
      assert.ok([403, 404].includes((await stranger(method, path, body)).status), `${method} ${path}`);
      // The same app through their own organization: not there.
      const through = await stranger(method, path.replace(partnerId, own), body);
      assert.ok([404, 422].includes(through.status), `${method} ${path} ${through.status}`);
      const helper = await member(method, path, body);
      if (method === 'GET') assert.equal(helper.status, 200);
      else assert.deepEqual(refused(helper), [403, 'partner.error.roleCannot'], `${method} ${path}`);
    }
    assert.equal((await member('POST', at('/automation-tokens'), { name: 'x', capabilities: ['versions'] })).status, 403);
    const now = await detail();
    assert.deepEqual([now.name, now.version, now.distributionChosen, now.versions.length], ['Notes', version, false, 1]);
  });

  test('gives its secret only when somebody asks for a new one', async (t) => {
    if (!api) return t.skip();
    const [[stored]] = await pool.query('SELECT client_secret_hash AS hash FROM apps WHERE id = ?', [appId]);
    const holds = async () => {
      const answers = [await owner('GET', at()), await owner('GET', `/partners/${partnerId}/apps`), await owner('GET', at('/versions'))];
      return JSON.stringify(answers);
    };
    const before = await holds();
    assert.ok(!before.includes(secret) && !before.includes(stored.hash) && !before.includes('ecretHash'));

    const attempt = (clientSecret) => token({
      grant_type: 'authorization_code', client_id: clientId, client_secret: clientSecret, code: 'nothing', redirect_uri: BACK,
    });
    const wrong = await attempt('wrong');
    const right = await attempt(secret);
    assert.notEqual(right.text, wrong.text, 'the secret is what is judged here');

    const { version } = await detail();
    const made = await owner('POST', at('/secret'), { version });
    assert.equal(made.status, 200, JSON.stringify({ ...made, data: null }));
    const next = made.data.clientSecret;
    assert.ok(next.length > 30 && next !== secret);
    assert.equal((await attempt(secret)).text, wrong.text, 'the old one stopped at once');
    assert.equal((await attempt(next)).text, right.text);
    const later = await holds();
    assert.ok(!later.includes(next));
    // From a page that did not see the change: nothing is replaced twice by accident.
    assert.deepEqual(refused(await owner('POST', at('/secret'), { version })), [422, 'app.error.changed']);
    secret = next;
  });

  test('takes its name, addresses and scopes from a version, which then stays as it is', async (t) => {
    if (!api) return t.skip();
    const bad = [
      [{ scopes: ['read_nothing_at_all'] }, 'app.error.unknownScope'], [{ appName: ' ' }, 'app.error.nameNeeded'],
      [{ redirectUris: [] }, 'app.error.redirectNeeded'], [{ redirectUris: ['http://app.example/cb'] }, 'app.error.redirect'],
      [{ appUrl: 'javascript:alert(1)' }, 'app.error.appUrl'], [{ webhookApiVersion: '1999-01' }, 'app.error.webhookVersion'],
    ];
    for (const [input, reason] of bad) {
      assert.deepEqual(refused(await owner('POST', at('/versions'), input)), [422, reason]);
    }
    const made = await owner('POST', at('/versions'), {
      appName: 'Better notes', scopes: ['read_products', 'write_products'], redirectUris: [BACK, `${BACK}2`], appUrl: 'https://app.example/',
    });
    assert.equal(made.status, 201, JSON.stringify(made));
    assert.equal(made.data.name, `notes-${run}-2`, 'a name nobody gave is made');
    assert.equal((await detail()).name, 'Notes', 'a draft changes nothing');
    const path = `/partners/${partnerId}/versions/${made.data.id}`;
    assert.equal((await owner('POST', `${path}/release`)).status, 200);
    const now = await detail();
    assert.deepEqual(
      [now.name, now.appUrl, now.redirectUris, now.requestedScopes],
      ['Better notes', 'https://app.example/', [BACK, `${BACK}2`], ['read_products', 'write_products']],
    );
    const { data: version } = await owner('GET', at(`/versions/${made.data.id}`));
    assert.deepEqual([version.status, version.current, version.createdBy, version.releasedBy], ['released', true, 'maker Builder', 'maker Builder']);
    assert.deepEqual(refused(await owner('PATCH', path, { name: 'changed' })), [422, 'app.error.released']);
    assert.deepEqual(refused(await owner('POST', `${path}/release`)), [422, 'app.error.released']);
  });

  test('gets its way to merchants once, and no developer lifts a suspension', async (t) => {
    if (!api) return t.skip();
    let { version } = await detail();
    assert.deepEqual(refused(await owner('POST', at('/distribution'), { method: 'everybody', version })), [422, 'app.error.distribution']);
    const chosen = await owner('POST', at('/distribution'), { method: 'public', version });
    assert.equal(chosen.status, 200, JSON.stringify(chosen));
    ({ version } = chosen.data);
    assert.deepEqual(refused(await owner('POST', at('/distribution'), { method: 'custom', version })), [422, 'app.error.distributionChosen']);
    assert.equal((await owner('PATCH', at(), { status: 'published', version })).status, 200);

    // Published: a restricted scope waits for the platform, and goes nowhere meanwhile.
    const restricted = (await owner('GET', '/oauth/scopes')).data.find((scope) => scope.restricted);
    if (restricted) {
      const wide = await owner('POST', at('/versions'), { scopes: ['read_products', restricted.key] });
      assert.deepEqual(refused(await owner('POST', `/partners/${partnerId}/versions/${wide.data.id}/release`)), [422, 'app.error.needsApproval']);
      const now = await detail();
      assert.ok(!now.versions.find(({ current }) => current).scopes.includes(restricted.key));
    }

    await pool.query("UPDATE apps SET status = 'suspended' WHERE id = ?", [appId]);
    ({ version } = await detail());
    assert.deepEqual(refused(await owner('PATCH', at(), { status: 'published', version })), [422, 'app.error.suspended']);
    assert.equal((await detail()).status, 'suspended');
  });
});
