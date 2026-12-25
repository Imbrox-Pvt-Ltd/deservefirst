/**
 * apps/api · tests/notifications.e2e.test.mjs
 * The emails a store sends, over HTTP: who may see and change them, that a
 * change is what a real contact message is emailed in, and that one store's
 * words and people are never another's.
 *
 * Nothing leaves the machine: the API keeps its emails in memory.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { request as httpRequest } from 'node:http';

import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const IN = 'seed-store-in';
const run = Date.now().toString(36);
const TEMPLATE = '/storefront/notifications/contact_message/template';

let api;
let owner;
let elsewhere;
let reader;
let editor;
let stranger;

const ok = async (promise, status = 200) => {
  const answer = await promise;
  assert.equal(answer.status, status, JSON.stringify(answer));
  return answer.data;
};
const refused = async (promise, status, reason) => {
  const answer = await promise;
  assert.deepEqual([answer.status, answer.reason], [status, reason], JSON.stringify(answer));
};

/** Each a visitor of their own: one alone may only write so often. */
let visitors = 0;
/** A visitor's form. The store is the host, which `fetch` will not set. */
const write = (store, body) =>
  new Promise((resolve, reject) => {
    const host = `${store}.localhost:${api.port}`;
    const form = new URLSearchParams({ form_type: 'contact', return_to: '/', email: 'visitor@example.test', name: 'Vi <b>', body }).toString();
    httpRequest({
      host: '127.0.0.1', port: api.port, path: '/contact', method: 'POST',
      headers: { host, 'x-forwarded-for': `10.3.0.${(visitors += 1)}`, origin: `http://${host}`, 'content-type': 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(form) },
    }, (response) => response.resume().on('end', () => resolve(response.headers.location))).on('error', reject).end(form);
  });

const mails = async (words) => {
  const { data } = await (await fetch(`${api.url}/2026-01/dev/mail?limit=100`)).json();
  assert.equal(data.transport, 'memory');
  return data.messages.filter(({ text, html }) => `${text}${html}`.includes(words));
};
/** Written and emailed: the notice goes out after the visitor has the answer. */
async function emailed(store, words, wanted = 1) {
  assert.match(await write(store, words), /posted=sent/);
  for (let tries = 0; tries < 40; tries += 1) {
    const found = await mails(words);
    if (found.length >= wanted) return found;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return mails(words);
}

before(async () => {
  if (!OWN_API_WANTED) return void console.log(skipNote('notifications', OWN_API_NEEDS));
  api = await startOwnApi('_notif', { MAIL_TRANSPORT: 'memory', TRUSTED_PROXIES: '127.0.0.1' });
  const crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await ok(owner('POST', '/auth/switch-store', { storeId: US }));
  elsewhere = await crowd.signIn('dev@acme.test');
  await ok(elsewhere('POST', '/auth/switch-store', { storeId: IN }));
  // The schema outlives a run, and an hour's messages outlive it too.
  const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
  const pool = await createMysqlPool(api.database);
  for (const table of ['store_email_confirmations', 'store_notifications', 'store_notification_recipients', 'contact_messages']) await pool.query(`DELETE FROM ${table}`);
  // The owner's account is confirmed, as the seed leaves it or not.
  await pool.query("UPDATE users SET email_verified_at = NOW() WHERE email = 'dev@acme.test'");
  await pool.query('UPDATE stores SET contact_email = NULL');
  await pool.end();
  const role = async (name, permissions) =>
    (await ok(owner('POST', '/auth/organization/roles', { name: `${name} ${run}`, permissions: ['store.read', ...permissions] }), 201)).id;
  reader = await crowd.hire(owner, 'reader', await role('Reads messages', ['store.settings.read', 'store.messages.read']), [US]);
  editor = await crowd.hire(owner, 'editor', await role('Reads settings', ['store.settings.read']), [US]);
  stranger = await crowd.hire(owner, 'stranger', await role('Writes', ['content.read']), [US]);
}, { timeout: PREPARING_MS });
after(async () => api?.stop());

/** Asks for the link and reads it from the letter. */
async function linkFor(person, email) {
  await ok(person('POST', '/storefront/store-email/confirmation'), 200);
  const letter = (await mails('confirm-store-email')).find(({ to }) => [to].flat().includes(email));
  const url = new URL(/https?:\/\/\S+confirm-store-email\S+/.exec(letter.text)[0]);
  return Object.fromEntries(url.searchParams);
}
const follow = (step, link) => people(api.url, run).ask(null, 'POST', `/auth/store-email/${step}`, link);

describe('notifications', { skip: !OWN_API_WANTED, concurrency: 1 }, () => {
  test('reading and changing need their rights', async () => {
    const list = await ok(reader('GET', '/storefront/notifications'));
    assert.deepEqual(list.notifications.map(({ name, enabled, changed }) => [name, enabled, changed]), [
      ['contact_message', true, false], ['contact_messages_summary', null, false],
    ]);
    assert.deepEqual(list.candidates, [], 'who works here is for whoever may choose them');
    await ok(reader('GET', TEMPLATE));
    const { userId } = (await ok(owner('GET', '/storefront/notifications'))).candidates[0];
    for (const [method, path, body] of [
      ['PATCH', '/storefront/notifications/contact_message', { enabled: false }],
      ['PUT', TEMPLATE, { subject: 'x', body: 'x', version: 0 }],
      ['POST', `${TEMPLATE}/revert`, { version: 0 }],
      ['POST', `${TEMPLATE}/preview`, { subject: 'x', body: 'x' }],
      ['POST', '/storefront/notification-recipients', { userId }],
      ['DELETE', `/storefront/notification-recipients/${userId}`],
    ]) assert.equal((await reader(method, path, body)).status, 403, `${method} ${path}`);
    for (const path of ['/storefront/notifications', TEMPLATE]) assert.equal((await stranger('GET', path)).status, 403, path);
  });

  test('a changed template is the email that is sent, in this store and no other', async () => {
    assert.match((await emailed('acme-us', `before ${run}`))[0].subject, /^New message for /);
    assert.doesNotMatch((await ok(owner('GET', TEMPLATE))).preview.html, /wrote this email/, 'the standard one is shown as it is sent');

    const words = { subject: `Own words ${run}`, body: '<h2>{{ sender.name }} wrote</h2><p>{{ message.body }}</p>' };
    const drawn = await ok(owner('POST', `${TEMPLATE}/preview`, words));
    assert.equal(drawn.subject, words.subject);
    assert.match(drawn.html, /wrote/);
    assert.equal((await ok(owner('GET', TEMPLATE))).changed, false, 'a preview keeps nothing');

    const saved = await ok(owner('PUT', TEMPLATE, { ...words, version: 0 }));
    assert.deepEqual([saved.changed, saved.version, saved.body], [true, 1, words.body]);
    await refused(owner('PUT', TEMPLATE, { ...words, version: 0 }), 409, 'notifications.error.changed');

    const [mail] = await emailed('acme-us', `after ${run}`);
    assert.equal(mail.subject, words.subject);
    assert.match(mail.html, /Vi &lt;b&gt; wrote/);
    assert.match(mail.html, /wrote this email/);
    assert.match(saved.preview.html, /wrote this email/);
    assert.match((await emailed('acme-in', `other ${run}`))[0].subject, /^New message for /);
    assert.equal((await ok(elsewhere('GET', TEMPLATE))).changed, false);
    // Another store's own first version stands beside this one's.
    assert.equal((await ok(elsewhere('PUT', TEMPLATE, { subject: 'Theirs', body: 'Theirs', version: 0 }))).version, 1);
    assert.equal((await ok(owner('GET', TEMPLATE))).subject, words.subject);

    const back = await ok(owner('POST', `${TEMPLATE}/revert`, { version: 1 }));
    assert.deepEqual([back.changed, back.version], [false, 2]);
    assert.match((await emailed('acme-us', `reverted ${run}`))[0].subject, /^New message for /);
    assert.equal((await ok(elsewhere('GET', TEMPLATE))).changed, true, 'and theirs is still theirs');
  });

  test('a template that is refused says why, and is not kept', async () => {
    for (const [body, reason] of [
      ['{% for i in (1..9) %}{% endfor %}', 'tag'], ['{{ store.id }}', 'value'], ['{% if (1..5000000) contains 0 %}x{% endif %}', 'range'], ['{{ shop.name }}'.repeat(6000), 'tooLong'], ['{{ shop.name | json }}', 'filter'], ['{% if a %}', 'themes.problem.notClosed'], ['', 'body.empty'], [7, 'body.empty'],
    ]) await refused(owner('PUT', TEMPLATE, { subject: 'x', body, version: 2 }), 422, reason.includes('themes.') ? reason : `notifications.error.${reason}`);
    assert.equal((await ok(owner('GET', TEMPLATE))).changed, false);
    for (const name of ['nothing', 'constructor', '__proto__']) {
      await refused(owner('GET', `/storefront/notifications/${name}/template`), 404, 'notifications.error.unknown');
    }
  });

  test('a colleague is told while they may read messages, and only one of this store', async () => {
    const { candidates } = await ok(owner('GET', '/storefront/notifications'));
    const chosen = candidates.find(({ email }) => email.startsWith('reader'));
    assert.ok(chosen, JSON.stringify(candidates));
    assert.equal(candidates.some(({ email }) => email.startsWith('editor')), false, 'who may not read messages is not offered');
    await ok(owner('POST', '/storefront/notification-recipients', { userId: chosen.userId }), 201);
    await ok(owner('POST', '/storefront/notification-recipients', { userId: chosen.userId }), 201);
    assert.deepEqual((await ok(owner('GET', '/storefront/notifications'))).recipients.map(({ userId }) => userId), [chosen.userId]);

    // The other store has never heard of them.
    await refused(elsewhere('POST', '/storefront/notification-recipients', { userId: chosen.userId }), 422, 'notifications.error.person');
    await refused(elsewhere('DELETE', `/storefront/notification-recipients/${chosen.userId}`), 404, 'notifications.error.personGone');
    const mine = (await ok(editor('GET', '/auth/session'))).userId;
    for (const userId of [mine, 'nobody', { $ne: 1 }, undefined]) {
      await refused(owner('POST', '/storefront/notification-recipients', { userId }), 422, 'notifications.error.person');
    }

    const told = await emailed('acme-us', `both ${run}`, 2);
    assert.equal(told.length, 2);
    assert.ok(told.some(({ to }) => [to].flat().includes(chosen.email.toLowerCase())));
    await ok(owner('DELETE', `/storefront/notification-recipients/${chosen.userId}`));
    assert.equal((await emailed('acme-us', `alone ${run}`)).length, 1);
  });

  test('a store email gets the store’s words only once its holder confirmed it', async () => {
    const email = `hello-${run}@shop.test`;
    const set = (contactEmail) => ok(owner('PATCH', '/auth/store-profile', { contactEmail }));
    await refused(owner('POST', '/storefront/store-email/confirmation'), 422, 'notifications.error.noEmail');
    await set(email);
    const { version } = await ok(owner('GET', TEMPLATE));
    const saved = await ok(owner('PUT', TEMPLATE, { subject: `Ours ${run}`, body: '<p>{{ message.body }}</p>', version }));
    assert.deepEqual(saved.unconfirmed, [email]);
    assert.equal((await ok(owner('GET', '/storefront/notifications'))).mainRecipient.confirmed, false);
    const own = async (word) => {
      const [mail] = await emailed('acme-us', `${word} ${run}`);
      assert.deepEqual([mail.to].flat(), [email]);
      return mail.subject === `Ours ${run}`;
    };
    /** Told that a message waits, and nothing the visitor typed is in it. */
    const onlyTold = async (word) => {
      const mine = async () => (await mails('')).filter(({ to, subject }) => [to].flat().includes(email) && /^New message for /.test(subject));
      const before = (await mine()).length;
      assert.deepEqual(await emailed('acme-us', `${word} ${run}`), []);
      const all = await mine();
      assert.equal(all.length, before + 1);
      assert.doesNotMatch(JSON.stringify(all), new RegExp(`visitor@example|Vi |${word}`));
    };
    await onlyTold('unconfirmed');

    assert.equal((await reader('POST', '/storefront/store-email/confirmation')).status, 403);
    const link = await linkFor(owner, email);
    assert.equal((await ok(follow('look', link))).email, email);
    await onlyTold('looked');
    for (const wrong of [{ ...link, store: IN }, { ...link, token: 'x' }, { store: US }, {}]) {
      await refused(follow('confirm', wrong), 400, 'auth.link.invalid');
    }
    const answers = await Promise.all([1, 2, 3].map(() => follow('confirm', link)));
    assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 400, 400]);
    await refused(follow('confirm', link), 400, 'auth.link.used');
    assert.equal(await own('confirmed'), true);
    assert.deepEqual((await ok(owner('GET', TEMPLATE))).unconfirmed, []);

    // Another field leaves it alone; another address ends it, and going back does not bring it back.
    await ok(owner('PATCH', '/auth/store-profile', { contactPhone: '123456' }));
    assert.deepEqual((await ok(owner('GET', TEMPLATE))).unconfirmed, []);
    await set(`other-${run}@shop.test`);
    await set(email);
    await onlyTold('changed');

    const late = await linkFor(owner, email);
    const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
    const pool = await createMysqlPool(api.database);
    const [rows] = await pool.query('SELECT * FROM store_email_confirmations');
    assert.equal(JSON.stringify(rows).includes(late.token), false, 'the secret is not stored');
    await pool.query("UPDATE store_email_confirmations SET expires_at = '2020-01-01'");
    await pool.end();
    await refused(follow('confirm', late), 400, 'auth.link.expired');

    // Counted per store: a third and a fourth letter go, a fifth does not.
    for (let n = 0; n < 2; n += 1) await ok(owner('POST', '/storefront/store-email/confirmation'));
    await refused(owner('POST', '/storefront/store-email/confirmation'), 422, 'mail.error.tooMany');
    // The address has had its letters too, whichever store asks.
    await ok(elsewhere('PATCH', '/auth/store-profile', { contactEmail: email }));
    await refused(elsewhere('POST', '/storefront/store-email/confirmation'), 422, 'mail.error.tooMany');
    // A colleague's confirmed account is proof enough of the same address.
    await set('dev@acme.test');
    assert.deepEqual((await ok(owner('GET', TEMPLATE))).unconfirmed, []);
    await ok(owner('POST', `${TEMPLATE}/revert`, { version: saved.version }));
    await set(null);
  });

  test('switched off, the message is kept and nobody is emailed', async () => {
    const { version: before } = await ok(owner('GET', TEMPLATE));
    await ok(owner('PATCH', '/storefront/notifications/contact_message', { enabled: false }));
    assert.match(await write('acme-us', `silent ${run}`), /posted=sent/);
    await new Promise((resolve) => setTimeout(resolve, 1500));
    assert.deepEqual(await mails(`silent ${run}`), []);
    // The switch leaves the template's version where it was.
    assert.equal((await ok(owner('GET', TEMPLATE))).version, before);
    assert.equal((await ok(elsewhere('GET', '/storefront/notifications'))).notifications[0].enabled, true);
    await ok(owner('PATCH', '/storefront/notifications/contact_message', { enabled: true }));
    await refused(owner('PATCH', '/storefront/notifications/contact_messages_summary', { enabled: false }), 422, 'notifications.error.switch');
    await refused(owner('PATCH', '/storefront/notifications/contact_message', { enabled: 'no' }), 422, 'notifications.error.switch');
  });
});
