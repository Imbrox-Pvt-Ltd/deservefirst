/**
 * apps/api · tests/render-crowd.e2e.test.mjs
 * Several stores with runaway themes at once, and stopping the platform.
 *
 * One such store may hold half the threads. Three might hold them all, and
 * then the question is what is left for everybody else: a page already made, a
 * page that has to be made, and the admin. The last part asks the process to
 * leave while a page that will never end is being made.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { askerOf, before, HANG, merchantOf, onlyLive } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

const needs = { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 };

test('several runaway themes at once', needs, async (t) => {
  const api = await startOwnApi('crowd');
  t.after(() => api.stop());
  const ask = askerOf(api);

  const stamp = Date.now().toString(36);
  const hosts = [];
  for (const index of [1, 2, 3]) {
    // An account each: how many stores one may have is not the question here.
    const email = `crowd-${stamp}-${index}@example.test`;
    const password = 'a-perfectly-fine-passphrase';
    const send = (body) => ask('127.0.0.1', '/2026-01/auth/login', { method: 'POST', body });
    const { rid } = JSON.parse((await send({ email })).body).data;
    assert.equal((await send({ rid, newPassword: password })).status, 200);
    const { admin, wear } = await merchantOf(ask, { email, password });
    const handle = `crowd-${stamp}-${index}`;
    const store = await admin('POST', '/stores', { name: handle, handle, type: 'live' });
    assert.equal(store.status, 201, store.text);
    await admin('POST', '/auth/switch-store', { storeId: store.data.id });
    assert.equal((await admin('PUT', '/storefront/access', { state: 'open' })).status, 200);
    // Every template hangs, so resting one of them leaves others to try.
    await wear({ 'layout/theme.liquid': before(onlyLive(HANG)) });
    hosts.push(`${handle}.localhost`);
  }

  const { admin } = await merchantOf(ask, { storeId: 'seed-store-us' });
  const victim = (path) => ask('acme-us.localhost', path);
  for (const path of ['/', '/', '/?posted=sent']) assert.equal((await victim(path)).status, 200);

  let running = true;
  const answers = [];
  const attack = Promise.all(hosts.map(async (host) => {
    for (let index = 0; running; index++) {
      const paths = ['/', '/blogs/news', '/search', '/nothing-here', '/pages/none'];
      answers.push(await ask(host, paths[index % paths.length]));
      await new Promise((done) => setTimeout(done, 250));
    }
  }));

  const slowest = { kept: 0, made: 0, admin: 0 };
  const made = [];
  for (const until = performance.now() + 15_000; performance.now() < until; ) {
    const kept = await victim('/');
    assert.equal(kept.headers['x-cache'], 'hit');
    slowest.kept = Math.max(slowest.kept, kept.ms);
    const screen = await admin('GET', '/content/blogs');
    assert.equal(screen.status, 200);
    slowest.admin = Math.max(slowest.admin, screen.ms);
    const page = await victim('/?posted=sent');
    made.push(page);
    slowest.made = Math.max(slowest.made, page.ms);
    await new Promise((done) => setTimeout(done, 100));
  }
  running = false;
  await attack;

  const told = Object.entries(slowest).map(([what, ms]) => `${what} ${Math.round(ms)} ms`).join(', ');
  t.diagnostic(`slowest answers of the store that did nothing: ${told}; ${made.length} pages made`);
  assert.ok(answers.length > 5 && answers.every(({ status }) => status === 503), 'the themes did run away');
  assert.ok(slowest.kept < 1_000, told);
  assert.ok(slowest.admin < 1_000, told);
  // A thread may be taken once by a store nobody knew to be costly.
  assert.ok(slowest.made < 5_500, told);
  const quick = made.filter(({ status, ms }) => status === 200 && ms < 1_000).length;
  assert.ok(quick >= made.length * 0.9, `${quick} of ${made.length} pages were quick`);
  assert.ok(answers.every(({ ms }) => ms < 10_000), 'even a costly store is answered');

  const under = ask(hosts[0], '/cart').catch(() => null);
  await new Promise((done) => setTimeout(done, 200));
  const from = performance.now();
  assert.equal(await api.stop(), 0, api.output());
  assert.ok(performance.now() - from < 8_000, `took ${Math.round(performance.now() - from)} ms to leave`);
  await under;
});
