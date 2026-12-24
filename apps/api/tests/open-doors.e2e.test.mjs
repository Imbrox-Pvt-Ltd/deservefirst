/**
 * apps/api · tests/open-doors.e2e.test.mjs
 * What somebody who has no business here can ask of a running API: letters to a
 * person they name, how the platform is built, the settings of modules a store
 * does not have, and forms with odd fields.
 *
 * SKIPPED unless `API_TEST_URL` names a stack.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { request } from 'node:http';
import { before, describe, test } from 'node:test';

import { PASSWORD, people } from './people.mjs';
import { apiBaseUrl, skipNote } from './stack.mjs';

const API = apiBaseUrl();
if (!API) console.log(skipNote('stack', 'API_TEST_URL'));

describe('doors that are open to everybody', { skip: !API && 'needs API_TEST_URL' }, () => {
  let run;
  let owner;
  before(async () => {
    run = people(API);
    owner = await run.signUp('door');
    const opened = await owner('POST', '/stores', { name: 'Door', handle: `door-${Date.now().toString(36)}`, type: 'live' });
    assert.equal(opened.status, 201, JSON.stringify(opened));
    assert.equal((await owner('POST', '/auth/switch-store', { storeId: opened.data.id })).status, 200);
  });

  const lettersTo = async (email, kind, wanted) => {
    for (let tries = 0; ; tries++) {
      const { data } = await run.ask(null, 'GET', '/dev/mail?limit=100');
      const found = data.messages.filter(({ to, metadata }) => to.includes(email) && metadata.kind === kind);
      if (found.length >= wanted || tries === 60) return found;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
  };

  const tokenIn = (letter) => new URL(letter.links[0]).searchParams.get('token');
  const use = (token, n) => run.ask(null, 'POST', '/auth/reset-password', { token, password: `${PASSWORD}-${n}` });

  test('how the platform is built is for its operator', async () => {
    const operator = await run.signIn('operator@deservefirst.test');
    for (const path of ['modules', 'hooks', 'routes', 'permissions']) {
      assert.equal((await run.ask(null, 'GET', `/platform/${path}`)).status, 403, `${path}, not signed in`);
      const refused = await owner('GET', `/platform/${path}`);
      assert.deepEqual([refused.status, refused.data], [403, null], `${path}, a merchant`);
      const shown = await operator('GET', `/platform/${path}`);
      assert.equal(shown.status, 200, path);
      assert.ok(JSON.stringify(shown.data).length > 100, path);
    }
  });

  test('a store reads the settings of the modules it has, and no others', async () => {
    const read = async () => {
      const { data: settings } = await owner('GET', '/platform/settings');
      const { data: values } = await owner('GET', '/platform/effective-settings');
      const keys = settings.map((entry) => entry.key).sort();
      assert.deepEqual(values.map((entry) => entry.key).sort(), keys);
      return keys;
    };
    const turn = async (enabled) =>
      assert.equal((await owner('PUT', '/platform/store-modules/orders', { enabled })).status, 200);

    // What may be in here at all is decided in `store-settings.test.mjs`.
    // Nothing else needs orders, so it can be switched off alone.
    await turn(true);
    const all = await read();
    assert.ok(all.includes('requestPrefix'), all.join());
    await turn(false);
    const without = await read();
    assert.ok(without.length > 0);
    assert.deepEqual(all.filter((key) => !without.includes(key)), ['quoteValidityDays', 'requestPrefix']);

    for (const path of ['settings', 'effective-settings']) {
      assert.equal((await run.ask(null, 'GET', `/platform/${path}`)).status, 401, path);
    }
  });

  test('a stranger cannot fill a mailbox, nor end the link its owner has', async () => {
    await run.signUp('mailbox');
    const email = run.address('mailbox');
    const reset = (to) => run.ask(null, 'POST', '/auth/forgot-password', { email: to });
    for (let index = 0; index < 4; index++) assert.equal((await reset(email)).status, 200);
    const letters = await lettersTo(email, 'password-reset', 4);
    assert.equal(letters.length, 4);

    const refused = await reset(email.toUpperCase());
    assert.deepEqual([refused.status, refused.reason], [422, 'mail.error.tooMany']);
    // An address nobody has is refused after as many, or the limit would tell.
    const nobody = run.address('nobody');
    for (let index = 0; index < 4; index++) assert.equal((await reset(nobody)).status, 200);
    assert.deepEqual(await reset(nobody), refused);

    // The first of the four still works, whatever was asked for after it.
    const changed = await use(tokenIn(letters.at(-1)), 2);
    assert.equal(changed.status, 200, JSON.stringify(changed));
    assert.equal((await lettersTo(email, 'password-reset', 5)).length, 4);
  });

  test('of several reset links one is used, and the others end with it', async () => {
    for (const [name, confirmed] of [['two-links', true], ['two-links-new', false]]) {
      const person = await run.signUp(name);
      const email = run.address(name);
      if (confirmed) {
        const [letter] = await lettersTo(email, 'email-verification', 1);
        assert.equal((await person('POST', '/auth/verify-email', { token: tokenIn(letter) })).status, 200);
      }
      const links = async (count, before) => {
        for (let index = 0; index < count; index++) await run.ask(null, 'POST', '/auth/forgot-password', { email });
        const letters = await lettersTo(email, 'password-reset', before + count);
        assert.equal(letters.length, before + count);
        return letters.slice(0, count).map(tokenIn);
      };

      const [newer, older] = await links(2, 0);
      assert.equal((await use(older, 3)).status, 200, name);
      const other = await use(newer, 4);
      assert.deepEqual([other.status, other.reason], [400, 'auth.link.revoked'], name);

      // Both at the same moment: one sets its password, and only that one signs in.
      const answers = await Promise.all((await links(2, 2)).map((token, index) => use(token, 5 + index)));
      assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 400], JSON.stringify(answers));
      const signsIn = await Promise.all([5, 6].map((n) =>
        run.ask(null, 'POST', '/auth/login', { email, password: `${PASSWORD}-${n}` })));
      assert.deepEqual(signsIn.map(({ cookie }) => Boolean(cookie)), answers.map(({ status }) => status === 200), name);
    }
  });

  test('the answer for an address that exists takes no longer', async () => {
    const times = { known: [], unknown: [] };
    for (let index = 0; index < 12; index++) {
      const name = `clock${index}`;
      await run.signUp(name);
      for (const [kind, email] of [['known', run.address(name)], ['unknown', run.address(`${name}-nobody`)]]) {
        const from = performance.now();
        await run.ask(null, 'POST', '/auth/forgot-password', { email });
        times[kind].push(performance.now() - from);
        await new Promise((resolve) => setTimeout(resolve, 60));
      }
    }
    const middle = (list) => list.sort((a, b) => a - b)[6];
    const [known, unknown] = [middle(times.known), middle(times.unknown)];
    assert.ok(Math.abs(known - unknown) < Math.max(4, unknown), `${known.toFixed(1)} and ${unknown.toFixed(1)} ms`);
  });

  test('a form may have a field with any name', async () => {
    const send = (type, body) =>
      new Promise((resolve, reject) => {
        const { hostname, port } = new URL(API);
        const host = `acme-us.localhost:${port}`;
        const headers = { host, origin: `http://${host}`, 'content-type': type, 'content-length': Buffer.byteLength(body) };
        request({ hostname, port, method: 'POST', path: '/contact', headers }, (answer) => {
          answer.resume();
          answer.on('end', () => resolve(answer.statusCode));
        }).on('error', reject).end(body);
      });
    for (const name of ['__proto__', 'constructor', 'toString', 'contact[__proto__]', 'contact[constructor]', 'properties[__proto__]']) {
      const part = `--b\r\nContent-Disposition: form-data; name="${name}"\r\n\r\nx\r\n`;
      for (const [type, body] of [
        ['application/x-www-form-urlencoded', `form_type=contact&${encodeURIComponent(name)}=x&${encodeURIComponent(name)}=y`],
        ['multipart/form-data; boundary=b', `${part}${part}--b--\r\n`],
        ['application/json', `{"form_type":"contact",${JSON.stringify(name)}:"x"}`],
      ]) {
        const status = await send(type, body);
        assert.ok(status < 500, `${name} as ${type}: ${status}`);
      }
    }
  });
});
