/**
 * apps/api · tests/signup-policy.e2e.test.mjs
 * Who may create an account: anyone by default, invited people when an operator
 * says so, and then nothing that tells a stranger which addresses have one.
 *
 * On an API of its own: the choice is the whole platform's.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { createOperator } from '../../../tools/platform-cli/src/create-operator.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const require = createRequire(import.meta.url);
const PASSWORD = 'four plain words here';
/** Any role the owner may hand out, in the way that role is handed out. */
const giveable = ({ roles: [role] }) => ({
  roleId: role.id,
  wholeOrganization: role.wholeOrganization,
  storeIds: role.wholeOrganization ? [] : role.storeIds.slice(0, 1),
});
const fresh = (word) => `${word}-${randomUUID().slice(0, 8)}@example.test`;

describe('who may create an account', { skip: OWN_API_WANTED ? false : `set ${OWN_API_NEEDS}` }, () => {
  let api;
  let pool;
  let operator;

  // An address of its own each time, so the sign-in limit is not what answers.
  let visitor = 0;
  const call = async (path, { method = 'POST', body, cookie } = {}) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method,
      headers: {
        'content-type': 'application/json',
        'x-forwarded-for': `198.51.100.${(visitor += 1) % 250}`,
        ...(cookie ? { cookie } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return {
      status: response.status,
      cookie: response.headers.get('set-cookie')?.split(';')[0],
      ...(await response.json()),
    };
  };
  const login = (body) => call('/auth/login', { body });
  const signIn = async (email) => (await login({ email, password: PASSWORD })).cookie;
  const choose = (policy, cookie = operator) => call('/platform/signup-policy', { body: { policy }, cookie });
  const signUp = async (email) => {
    const { data } = await login({ email });
    return { step: data.step, rid: data.rid, answer: await login({ rid: data.rid, newPassword: PASSWORD, firstName: 'New' }) };
  };

  before(async () => {
    api = await startOwnApi('_signup', { TRUSTED_PROXIES: '127.0.0.1,::1' });
    pool = await require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js')).createMysqlPool(api.database);
    await pool.query("DELETE FROM `platform_settings` WHERE `handle` = 'auth.signup'");
    const email = fresh('operator');
    await createOperator(ROOT, { email, add: true, url: api.database, password: async () => PASSWORD, name: async () => 'Olive Operator' });
    operator = await signIn(email);
  });
  after(async () => {
    await pool?.end();
    await api?.stop();
  });

  test('anyone may, until an operator decides', async () => {
    assert.equal((await call('/platform/signup-policy', { method: 'GET', cookie: operator })).data.policy, 'anyone');
    assert.equal((await call('/auth/methods?surface=signup', { method: 'GET' })).data.accounts, 'anyone');
    const { step, answer } = await signUp(fresh('open'));
    assert.equal(step, 'signup');
    assert.equal(answer.status, 200);
  });

  test('only an operator may decide, and only between the two', async () => {
    const email = fresh('merchant');
    await signUp(email);
    assert.equal((await choose('invited', await signIn(email))).status, 403);
    assert.ok([401, 403].includes((await choose('invited', '')).status));
    assert.equal((await choose('nobody')).status, 422);
    assert.equal((await call('/platform/signup-policy', { method: 'GET', cookie: operator })).data.policy, 'anyone');
  });

  test('closed: known and unknown addresses are answered alike at every step', async () => {
    const known = fresh('known');
    await signUp(known);
    // Reached the sign-up step while it was open.
    const [early, unknown] = [fresh('waiting'), fresh('unknown')];
    const waiting = (await login({ email: early })).data.rid;
    assert.equal((await choose('invited')).data.policy, 'invited');

    const late = await login({ rid: waiting, newPassword: PASSWORD, firstName: 'Late' });
    assert.equal(late.status, 403);
    assert.equal(late.errors[0].reason, 'auth.error.invitedOnly');

    const seen = [];
    for (const email of [known, unknown]) {
      const looked = await login({ email });
      const flow = await call(`/auth/flow/${looked.data.rid}`, { method: 'GET' });
      const created = await login({ rid: looked.data.rid, newPassword: PASSWORD, firstName: 'Sly' });
      const refused = await login({ rid: looked.data.rid, email, password: 'not the password' });
      const direct = await login({ email, password: 'not the password' });
      seen.push(
        [looked.data.step, flow.data.step, created.status, created.errors[0], refused.status, refused.errors[0], direct.status, direct.errors[0]]
          .map((part) => JSON.stringify(part).replaceAll(looked.data.rid, 'RID').replaceAll(email, 'EMAIL')),
      );
    }
    assert.deepEqual(seen[0], seen[1]);
    assert.ok(seen[0].includes('"password"'));
    const [[{ n }]] = await pool.query("SELECT COUNT(*) AS n FROM `users` WHERE `email` IN (?, ?)", [unknown, early]);
    assert.equal(Number(n), 0);
    assert.ok(await signIn(known), 'somebody with an account still signs in');
  });

  test('closed: refusing an unknown address costs what a wrong password costs', async () => {
    const known = fresh('timed');
    await choose('anyone');
    await signUp(known);
    await choose('invited');
    const time = async (email) => {
      const { data } = await login({ email });
      const from = performance.now();
      await login({ rid: data.rid, email, password: 'not the password' });
      return performance.now() - from;
    };
    const median = async (email) => {
      const all = [];
      for (let i = 0; i < 7; i += 1) all.push(await time(email()));
      return all.sort((a, b) => a - b)[3];
    };
    const [real, none] = [await median(() => known), await median(() => fresh('ghost'))];
    assert.ok(none > real / 2, `${none.toFixed(1)} ms against ${real.toFixed(1)} ms`);
  });

  test('closed: an operator is still created from the terminal, and the change is on record', async () => {
    await choose('invited');
    const email = fresh('second');
    await createOperator(ROOT, { email, add: true, url: api.database, password: async () => PASSWORD });
    assert.ok(await signIn(email));
    const [records] = await pool.query("SELECT `from_status`, `to_status` FROM `operator_actions` WHERE `action` = 'platform.signup_changed'");
    assert.ok(records.some((record) => record.from_status === 'anyone' && record.to_status === 'invited'));
  });

  test('closed: an invitation still makes an account', async () => {
    await choose('invited');
    const owner = await login({ email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' });
    assert.ok(owner.cookie, 'the seeded owner signs in');
    await call('/auth/switch-store', { cookie: owner.cookie, body: { storeId: owner.data.stores[0].id } });
    const { data: staff } = await call('/auth/organization/users', { method: 'GET', cookie: owner.cookie });
    const invited = fresh('invited');
    const sent = await call('/auth/organization/invitations', {
      cookie: owner.cookie,
      body: { email: invited, ...giveable(staff) },
    });
    assert.ok(sent.status < 300, JSON.stringify(sent.errors));
    const mailbox = await (await fetch(`${api.url}/2026-01/dev/mail`)).json();
    const token = /invitation\?token=([\w-]+)/.exec(JSON.stringify(mailbox.data))?.[1];
    assert.ok(token, 'the link was sent');
    const accepted = await call('/auth/invitations/accept', { body: { token, password: PASSWORD, firstName: 'Ina', lastName: 'Vited' } });
    assert.ok(accepted.status < 300, JSON.stringify(accepted.errors));
    assert.ok(await signIn(invited));
  });
});
