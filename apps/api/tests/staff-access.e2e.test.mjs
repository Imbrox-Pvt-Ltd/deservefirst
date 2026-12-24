/**
 * apps/api · tests/staff-access.e2e.test.mjs
 * An invited colleague, over HTTP: which stores open, what they may do there,
 * and what is left of it after each change.
 *
 * The unit tests hold the rules against memory. This holds the statements and
 * the wiring: an invited colleague once passed every rule and then resolved to
 * no store at all, because the row that was written and the query that read it
 * had never met.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const V = '2026-01';
const US = 'seed-store-us';
const IN = 'seed-store-in';
const PASSWORD = 'a-perfectly-fine-passphrase';
const run = Date.now().toString(36);
const address = (name) => `${name}-${run}@staff.test`;

let api;
let pool;
let owner;

const ask = async (cookie, method, path, body) => {
  const response = await fetch(`${api.url}/${V}${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const answer = await response.json();
  return {
    status: response.status,
    data: answer.data,
    reason: answer.errors?.[0]?.reason ?? answer.errors?.[0]?.code,
    cookie: /df_session=[^;]*/.exec(response.headers.get('set-cookie') ?? '')?.[0],
  };
};

const signIn = async (email, storeId = null) => {
  const { cookie, ...rest } = await ask(null, 'POST', '/auth/login', { email, password: PASSWORD });
  assert.ok(cookie, `could not sign in as ${email}: ${JSON.stringify(rest)}`);
  const call = (method, path, body) => ask(cookie, method, path, body);
  if (storeId) assert.equal((await call('POST', '/auth/switch-store', { storeId })).status, 200);
  return call;
};

const storesOf = async (call) =>
  (await call('GET', '/auth/session')).data.stores.map((store) => store.id).sort();

const assertSignedOut = async (call) => {
  assert.equal((await call('GET', '/auth/session')).data, null);
  // No session is no store either, which is what the content routes ask for first.
  assert.ok((await call('GET', '/content/blog_posts')).status >= 400);
};

const roleNamed = async (preset) => {
  const { data } = await owner('GET', '/auth/organization/users');
  return data.roles.find((role) => role.preset === preset || role.name === preset);
};

const person = async (email) =>
  (await owner('GET', '/auth/organization/users')).data.people.find((entry) => entry.email === email);

const invite = async (email, preset, storeIds) =>
  owner('POST', '/auth/organization/invitations', {
    email, roleId: (await roleNamed(preset)).id, storeIds,
  });

const linkFor = async (email) => {
  const { data } = await owner('GET', '/dev/mail?limit=100');
  const mail = data.messages.find((message) => JSON.stringify(message.to).includes(email));
  assert.ok(mail, `no invitation was sent to ${email}`);
  return /token=([A-Za-z0-9_-]+)/.exec(JSON.stringify(mail))[1];
};

const accept = (token, over = {}) =>
  ask(null, 'POST', '/auth/invitations/accept', {
    token, password: PASSWORD, firstName: 'Noor', lastName: 'Haddad', locale: 'fr', ...over,
  });

const join = async (name, preset, storeIds) => {
  const email = address(name);
  assert.equal((await invite(email, preset, storeIds)).status, 201);
  assert.equal((await accept(await linkFor(email))).status, 200);
  return { email, call: await signIn(email, storeIds[0]), userId: (await person(email)).userId };
};

const draft = (call, title) => call('POST', '/content/blog_posts', { title, body: '<p>Text</p>' });
const publish = (call, post) =>
  call('PATCH', `/content/blog_posts/${post.id}`, { status: 'published', version: post.version });

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('staff access', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_staff', { MAIL_TRANSPORT: 'memory' });
  pool = await createMysqlPool(api.database);
  owner = await signIn('dev@acme.test', US);
});

after(async () => {
  await api?.stop();
  await pool?.end();
});

describe('a colleague, from the invitation to the removal', { concurrency: 1 }, () => {
  test('an author enters the chosen store, writes a draft and cannot publish it', async (t) => {
    if (!api) return t.skip();
    const { email, call } = await join('author', 'blog-author', [US]);
    assert.deepEqual(await storesOf(call), [US]);
    assert.equal((await call('POST', '/auth/switch-store', { storeId: IN })).status >= 400, true);
    const { data: me } = await call('GET', '/auth/session');
    assert.deepEqual([...me.permissions].sort(), [
      'content.entries.manage', 'content.entries.read', 'content.manage', 'content.read', 'content.types.read',
      'files.read', 'files.write', 'store.read',
    ]);
    assert.equal(me.locale, 'fr-FR');
    assert.equal((await call('GET', '/auth/me')).data.emailVerified, true, 'the link reached that address');

    const written = await draft(call, `Draft ${run}`);
    assert.equal(written.status, 201, JSON.stringify(written));
    assert.equal((await publish(call, written.data)).status, 403);
    for (const path of ['/content/comments/none/approve', '/content/comments/bulk']) {
      assert.equal((await call('POST', path, { action: 'approve', ids: [] })).status, 403, path);
    }
    assert.equal((await call('GET', '/auth/organization/users')).status, 403);
    assert.equal((await call('POST', '/auth/organization/invitations', { email: 'x@staff.test' })).status, 403);

    // The role is changed while they are signed in: it applies to the next request.
    const { userId } = await person(email);
    const editor = await roleNamed('content-editor');
    assert.equal(
      (await owner('POST', `/auth/organization/members/${userId}/access`, { roleId: editor.id, storeIds: [US] })).status,
      200,
    );
    assert.equal((await publish(call, written.data)).status, 200);

    // And removal ends the session itself.
    assert.equal((await owner('POST', `/auth/organization/members/${userId}/remove`, {})).status, 200);
    await assertSignedOut(call);
    assert.equal(await person(email), undefined);
  });

  test('two stores open two; taking one away ends the session that is in it', async (t) => {
    if (!api) return t.skip();
    const { email, call, userId } = await join('two', 'content-editor', [US, IN]);
    assert.deepEqual(await storesOf(call), [IN, US]);
    const elsewhere = await signIn(email, IN);

    const removed = await owner('POST', `/auth/organization/members/${userId}/stores/${US}/remove`, {});
    assert.equal(removed.status, 200, JSON.stringify(removed));
    await assertSignedOut(call);
    assert.deepEqual(await storesOf(elsewhere), [IN]);
    assert.equal((await elsewhere('GET', '/content/blog_posts')).status, 200);
  });

  test('a store unticked in Change access is gone at once, open session included', async (t) => {
    if (!api) return t.skip();
    const { email, call, userId } = await join('unticked', 'content-editor', [US, IN]);
    const elsewhere = await signIn(email, IN);
    assert.equal((await call('GET', '/content/blog_posts')).status, 200);
    const author = await roleNamed('blog-author');
    const save = (body) => owner('POST', `/auth/organization/members/${userId}/access`, { roleId: author.id, storeIds: [IN], ...body });

    // A store of another organisation is refused, and nothing of the rest is done.
    const stranger = people(api.url);
    const outsider = await stranger.signUp('unticked-outsider');
    const { data: theirs } = await outsider('POST', '/stores', { name: 'Theirs', handle: `theirs-${run}`, type: 'live' });
    for (const id of [theirs.id, 'no-such-store']) {
      const refused = await save({ leaveStoreIds: [US, id] });
      assert.deepEqual([refused.status, refused.reason], [422, 'staff.error.storeNotYours']);
    }
    assert.equal((await call('GET', '/content/blog_posts')).status, 200);

    assert.equal((await save({ leaveStoreIds: [US] })).status, 200);
    await assertSignedOut(call);
    assert.deepEqual(await storesOf(elsewhere), [IN]);
    assert.equal((await elsewhere('GET', '/content/blog_posts')).status, 200);
    assert.ok((await elsewhere('POST', '/auth/switch-store', { storeId: US })).status >= 400);
    const [left] = await pool.query('SELECT store_id FROM role_assignments WHERE user_id = ?', [userId]);
    assert.deepEqual(left.map((row) => row.store_id), [IN]);
  });

  test('two managers with the same dialog open: the second save does not undo the first', async (t) => {
    if (!api) return t.skip();
    const { call, userId } = await join('fought-over', 'content-editor', [US, IN]);
    const author = await roleNamed('blog-author');
    const seen = { storeIds: [US, IN], wholeOrganization: false };
    const save = (body) => owner('POST', `/auth/organization/members/${userId}/access`, { roleId: author.id, seen, ...body });
    const held = async () => (await pool.query('SELECT store_id FROM role_assignments WHERE user_id = ?', [userId]))[0].map((row) => row.store_id);

    // At the same moment, each keeping the store the other takes away.
    const both = await Promise.all([
      save({ storeIds: [IN], leaveStoreIds: [US] }),
      save({ storeIds: [US], leaveStoreIds: [IN] }),
    ]);
    assert.deepEqual(both.map(({ status }) => status).sort(), [200, 422], JSON.stringify(both));
    assert.equal(both.find(({ status }) => status === 422).reason, 'staff.error.changedMeanwhile');
    const first = await held();
    assert.equal(first.length, 1);

    // And later, from a dialog that still has both ticked.
    assert.equal((await save({ storeIds: [US, IN] })).reason, 'staff.error.changedMeanwhile');
    assert.deepEqual(await held(), first);
    if (first[0] === IN) await assertSignedOut(call);
  });

  test('a store manager cannot learn from "seen" where else a colleague works', async (t) => {
    if (!api) return t.skip();
    const created = await owner('POST', '/auth/organization/roles', {
      name: `Floor lead ${run}`,
      permissions: ['store.read', 'store.staff.manage', 'content.read', 'content.manage', 'files.read', 'files.write'],
    });
    assert.equal(created.status, 201, JSON.stringify(created));
    const lead = await join('floor', `Floor lead ${run}`, [US]);
    const here = await join('only-here', 'blog-author', [US]);
    const both = await join('both-stores', 'blog-author', [US, IN]);
    const author = await roleNamed('blog-author');
    const claim = (userId, storeIds, wholeOrganization = false) =>
      lead.call('POST', `/auth/organization/members/${userId}/access`, {
        roleId: author.id, storeIds: [US], leaveStoreIds: [], seen: { storeIds, wholeOrganization },
      });

    for (const { userId } of [here, both]) {
      for (const storeIds of [[US, IN], [IN], ['no-such-store']]) {
        const { status, reason } = await claim(userId, storeIds);
        assert.deepEqual([status, reason], [422, 'staff.error.storeNotYours'], `${userId} ${storeIds}`);
      }
    }
    // What this manager's own screen shows, and so all that the dialog sends.
    const { data } = await lead.call('GET', '/auth/organization/users');
    assert.deepEqual(data.stores.map(({ id }) => id), [US]);
    const shown = data.people.find(({ userId }) => userId === both.userId);
    assert.deepEqual([shown.stores.map(({ id }) => id), shown.organizationRoles], [[US], []]);
    assert.equal((await claim(both.userId, [US], true)).reason, 'staff.error.changedMeanwhile');
    assert.equal((await claim(both.userId, [US])).status, 200);
    assert.deepEqual(await storesOf(await signIn(both.email)), [IN, US]);

    // Not on that screen: whatever is claimed about the organisation, one answer.
    const away = await join('only-there', 'blog-author', [IN]);
    await pool.query('UPDATE role_assignments SET store_id = NULL WHERE user_id = ?', [away.userId]);
    const listed = (await lead.call('GET', '/auth/organization/users')).data.people;
    assert.equal(listed.some(({ userId }) => userId === away.userId), false);
    const answers = [await claim(away.userId, [], true), await claim(away.userId, [], false)];
    assert.deepEqual(answers.map(({ reason }) => reason), Array(2).fill('staff.error.notHere'));
  });

  test('somebody the old invitations let in nowhere is shown, and one act lets them in', async (t) => {
    if (!api) return t.skip();
    const { email, userId } = await join('stranded', 'content-editor', [US]);
    // Exactly the rows the old code wrote: no store on either.
    await pool.query('UPDATE memberships SET store_id = NULL, invitation_id = NULL WHERE user_id = ?', [userId]);
    await pool.query('UPDATE role_assignments SET store_id = NULL WHERE user_id = ?', [userId]);

    const before = await signIn(email);
    assert.deepEqual(await storesOf(before), []);
    assert.deepEqual((await person(email)).stores, []);

    const author = await roleNamed('blog-author');
    const given = await owner('POST', `/auth/organization/members/${userId}/access`, {
      roleId: author.id, storeIds: [IN],
    });
    assert.equal(given.status, 200, JSON.stringify(given));
    const now = await signIn(email, IN);
    assert.deepEqual(await storesOf(now), [IN]);
    assert.equal((await now('GET', '/auth/session')).data.permissions.includes('content.publish'), false);
    assert.deepEqual((await person(email)).organizationRoles, []);
  });

  test('a role without a seat grants nothing, even to a session already in the store', async (t) => {
    if (!api) return t.skip();
    const { call, userId } = await join('leftover', 'blog-author', [US]);
    assert.equal((await call('GET', '/content/blog_posts')).status, 200);
    await pool.query("UPDATE memberships SET status = 'revoked' WHERE user_id = ?", [userId]);
    assert.equal((await call('GET', '/content/blog_posts')).status, 403);
    assert.equal((await call('POST', '/auth/switch-store', { storeId: US })).status >= 400, true);
  });

  test('the link: single use under a race, dead when withdrawn, dead when expired', async (t) => {
    if (!api) return t.skip();
    const email = address('race');
    assert.equal((await invite(email, 'blog-author', [US])).status, 201);
    const token = await linkFor(email);
    const answers = await Promise.all([accept(token), accept(token), accept(token)]);
    assert.deepEqual(answers.map((answer) => answer.status).sort(), [200, 422, 422]);
    assert.equal((await accept(token)).reason, 'invitation.error.used');

    const late = address('late');
    const sent = await invite(late, 'blog-author', [US]);
    const old = await linkFor(late);
    await owner('POST', `/auth/organization/invitations/${sent.data.membershipId}/revoke`, {});
    assert.equal((await accept(old)).reason, 'invitation.error.withdrawn');
    assert.equal((await invite(late, 'content-editor', [IN])).status, 201);
    assert.equal((await accept(old)).reason, 'invitation.error.withdrawn');

    const fresh = await linkFor(late);
    assert.notEqual(fresh, old);
    await pool.query("UPDATE verification_tokens SET expires_at = '2020-01-01' WHERE user_id = ?", [sent.data.userId]);
    assert.equal((await accept(fresh)).reason, 'invitation.error.expired');
  });

  test('a store manager stays inside their store and below their own role', async (t) => {
    if (!api) return t.skip();
    const created = await owner('POST', '/auth/organization/roles', {
      name: `Shop lead ${run}`,
      permissions: ['store.read', 'store.staff.manage', 'content.read', 'content.manage', 'files.read', 'files.write'],
    });
    assert.equal(created.status, 201, JSON.stringify(created));
    const lead = await join('lead', `Shop lead ${run}`, [US]);
    const { data: seen } = await lead.call('GET', '/auth/organization/users');
    assert.deepEqual(seen.stores.map((store) => store.id), [US]);
    const offered = seen.roles.map((role) => role.preset ?? role.name);
    assert.ok(offered.includes('blog-author'));
    assert.ok(!offered.includes('content-editor'), 'publishing is not theirs to give');

    const [author, editor] = [await roleNamed('blog-author'), await roleNamed('content-editor')];
    const send = (roleId, storeIds, more = {}) =>
      lead.call('POST', '/auth/organization/invitations', { email: address('by-lead'), roleId, storeIds, ...more });
    assert.equal((await send(author.id, [IN])).reason, 'staff.error.storeNotYours');
    assert.equal((await send(author.id, ['another-store'])).reason, 'staff.error.storeNotYours');
    assert.equal((await send(editor.id, [US])).reason, 'staff.error.roleAboveYou');
    const all = (await owner('GET', '/auth/organization/users')).data.roles.find((role) => role.wholeOrganization);
    assert.ok(all, 'the owner is offered a role for the whole organisation');
    assert.equal(all.system, true, 'built in, so a screen may translate its name');
    assert.equal((await send(all.id, [], { wholeOrganization: true })).reason, 'staff.error.organizationNotYours');
    assert.equal((await send(author.id, [US])).status, 201);

    const boss = (await owner('GET', '/auth/session')).data.userId;
    const act = await lead.call('POST', `/auth/organization/members/${boss}/stores/${US}/remove`, {});
    assert.equal(act.reason, 'staff.error.personAboveYou');
  });

  test('an organisation role is refused until it is said, then opens every store', async (t) => {
    if (!api) return t.skip();
    const email = address('partner');
    const { data } = await owner('GET', '/auth/organization/users');
    const role = data.roles.find((entry) => entry.wholeOrganization);
    const send = (body) => owner('POST', '/auth/organization/invitations', { email, roleId: role.id, ...body });
    assert.equal((await send({ storeIds: [US] })).reason, 'staff.error.reachesOrganization');
    assert.equal((await send({ wholeOrganization: true })).status, 201);
    assert.equal((await accept(await linkFor(email))).status, 200);
    assert.deepEqual(await storesOf(await signIn(email)), [IN, US]);
  });

  test('two owners removing each other at one moment leave exactly one', async (t) => {
    if (!api) return t.skip();
    const ownerRole = await roleNamed('Organization owner');
    const give = (call, userId, body) =>
      call('POST', `/auth/organization/members/${userId}/access`, body);
    const pair = [];
    for (const name of ['first', 'second']) {
      const joined = await join(name, 'content-editor', [US]);
      const given = await give(owner, joined.userId, { roleId: ownerRole.id, wholeOrganization: true });
      assert.equal(given.status, 200, JSON.stringify(given));
      pair.push(joined);
    }
    const [first, second] = pair;
    const seed = await person('dev@acme.test');
    // These two alone, or a third owner would be the reason either may go.
    for (const other of (await owner('GET', '/auth/organization/users')).data.people) {
      const theirs = other.organizationRoles.some((role) => role.name === 'Organization owner');
      if (theirs && ![seed.userId, first.userId, second.userId].includes(other.userId)) {
        await first.call('POST', `/auth/organization/members/${other.userId}/remove`);
      }
    }
    assert.equal((await first.call('POST', `/auth/organization/members/${seed.userId}/access`, {
      roleId: (await roleNamed('content-editor')).id, storeIds: [US, IN],
    })).status, 200);

    try {
      // Held where a removal starts to write, so both have read the staff by then
      // unless reading waits its turn. Without this they rarely meet.
      const held = await pool.getConnection();
      await held.beginTransaction();
      await held.query('SELECT id FROM role_assignments WHERE user_id IN (?, ?) FOR UPDATE', [
        first.userId, second.userId,
      ]);
      setTimeout(() => void held.commit().then(() => held.release()), 1000);
      const answers = await Promise.all([
        first.call('POST', `/auth/organization/members/${second.userId}/remove`),
        second.call('POST', `/auth/organization/members/${first.userId}/remove`),
      ]);
      assert.equal(answers.filter(({ status }) => status === 200).length, 1, JSON.stringify(answers));
      assert.ok(answers.every(({ status }) => status < 500), JSON.stringify(answers));
    } finally {
      // Whoever is left gives the seeded owner their organisation back.
      for (const { call } of pair) {
        await give(call, seed.userId, { roleId: ownerRole.id, wholeOrganization: true });
      }
    }
    const left = await person('dev@acme.test');
    assert.deepEqual(left.organizationRoles.map((role) => role.name), ['Organization owner']);
    const { data } = await owner('GET', '/auth/organization/users');
    const owners = data.people.filter((entry) => entry.organizationRoles.some((role) => role.name === 'Organization owner'));
    assert.equal(owners.filter((entry) => pair.some(({ userId }) => userId === entry.userId)).length, 1);
    for (const { userId } of pair) await owner('POST', `/auth/organization/members/${userId}/remove`);
  });
});
