/**
 * Storefront · tests/render-pool.test.mjs
 * That a page which will not end is stopped, and that nobody else waits for it.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

import { RenderPool, renderThreadsFrom } from '../../../dist/storefront/infrastructure/index.js';

const file = fileURLToPath(new URL('./support/render-thread-stub.mjs', import.meta.url));
const job = (storeId, path) => ({ storeId, path });

async function poolOf(t, options = {}) {
  const pool = new RenderPool({ file, threads: 2, limitMs: 400, ...options });
  await pool.start();
  t.after(() => pool.stop());
  return pool;
}

test('a pool that was never started renders nothing, so the caller does', () => {
  assert.equal(new RenderPool({ file, threads: 2, limitMs: 400 }).render(job('a', '/')), null);
});

test('a hanging page is stopped, named, and holds up nobody else', async (t) => {
  const pool = await poolOf(t);
  const hanging = pool.render(job('bad', '/hang'));

  const started = performance.now();
  const other = await pool.render(job('good', '/'));
  assert.equal(other.kind, 'done');
  assert.ok(performance.now() - started < 200, 'the other store waited for the hanging one');

  assert.deepEqual(await hanging, {
    kind: 'limited',
    reason: 'time',
    template: 'sections/hang.liquid',
    where: null,
  });
  // Its thread is gone; the store itself is served again by the next one.
  assert.equal((await pool.render(job('bad', '/'))).kind, 'done');
});

test('five hanging pages of one store leave a thread for the others', async (t) => {
  const pool = await poolOf(t, { limitMs: 300 });
  const hanging = Array.from({ length: 5 }, () => pool.render(job('bad', '/hang')));
  for (let index = 0; index < 10; index++) {
    const started = performance.now();
    assert.equal((await pool.render(job('good', '/'))).kind, 'done');
    assert.ok(performance.now() - started < 200, `page ${index} waited`);
    await new Promise((done) => setTimeout(done, 40));
  }
  for (const page of hanging) assert.notEqual((await page).kind, 'done');
});

test('the store that cost a thread does not get the last one while a new one starts', async (t) => {
  const pool = await poolOf(t, { limitMs: 200 });
  // Both threads must be up, or this would only show that starting is slow.
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  process.env.STUB_START_MS = '600';
  t.after(() => delete process.env.STUB_START_MS);
  const hanging = [pool.render(job('bad', '/hang')), pool.render(job('bad', '/hang'))];
  await hanging[0];
  // The first is stopped. Its second page waits; the other store does not.
  const started = performance.now();
  await pool.render(job('good', '/'));
  const during = [];
  for (let index = 0; index < 5; index++) {
    const from = performance.now();
    await pool.render(job('good', '/'));
    during.push(performance.now() - from);
  }
  assert.ok(performance.now() - started < 150, `waited: ${during.map(Math.round)}`);
  assert.equal((await hanging[1]).kind, 'limited');
});

test('a page that waits for the database is not mistaken for one that works too long', async (t) => {
  const pool = await poolOf(t, { limitMs: 100 });
  assert.equal((await pool.render(job('a', '/wait500'))).kind, 'done');
});

test('a page that waits for ever is given up without blaming the theme', async (t) => {
  const pool = await poolOf(t, { limitMs: 100, longestMs: 300 });
  assert.deepEqual(await pool.render(job('a', '/wait9000')), { kind: 'busy' });
});

test('running out of memory ends the thread and not the platform', async (t) => {
  const pool = await poolOf(t, { limitMs: 10_000, memoryMb: 32 });
  const outcome = await pool.render(job('bad', '/fill'));
  assert.equal(outcome.kind, 'limited');
  assert.equal(outcome.reason, 'memory');
  assert.equal((await pool.render(job('good', '/'))).kind, 'done');
});

test('a thread that dies is replaced, and an ordinary error is passed on', async (t) => {
  const pool = await poolOf(t);
  assert.equal((await pool.render(job('bad', '/die'))).reason, 'crash');
  await assert.rejects(() => pool.render(job('bad', '/fail')), /the database said no/);
  assert.equal((await pool.render(job('bad', '/'))).kind, 'done');
});

test('a store with too many pages waiting is told so at once', async (t) => {
  const pool = await poolOf(t, { queuedPerStore: 2 });
  const pages = Array.from({ length: 4 }, () => pool.render(job('a', '/wait150')));
  assert.deepEqual((await Promise.all(pages)).map((page) => page.kind), ['done', 'done', 'done', 'busy']);
});

test('a crowd that can be answered in good time is answered, and a second store does not notice', async (t) => {
  const pool = await poolOf(t);
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  const crowd = Array.from({ length: 200 }, () => pool.render(job('a', '/wait3')));
  for (let index = 0; index < 5; index++) {
    const started = performance.now();
    assert.equal((await pool.render(job('b', '/'))).kind, 'done');
    assert.ok(performance.now() - started < 100, `page ${index} waited`);
  }
  const kinds = (await Promise.all(crowd)).map((page) => page.kind);
  assert.equal(kinds.filter((kind) => kind === 'done').length, 200);
});

test('stores take turns: with a crowd on every thread, another store is next and not last', async (t) => {
  const pool = await poolOf(t);
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80')), pool.render(job('known', '/'))]);
  const crowds = ['a', 'b'].flatMap((store) => Array.from({ length: 60 }, () => pool.render(job(store, '/wait20'))));
  for (const store of ['known', 'never seen', 'known']) {
    const started = performance.now();
    assert.equal((await pool.render(job(store, '/'))).kind, 'done');
    assert.ok(performance.now() - started < 200, `${store} waited ${Math.round(performance.now() - started)} ms`);
  }
  await pool.stop();
  await Promise.all(crowds);
});

test('when every place is taken, the longest crowd makes room', async (t) => {
  const pool = await poolOf(t, { queued: 10 });
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  const crowd = Array.from({ length: 11 }, () => pool.render(job('a', '/wait40')));
  const others = ['b', 'c', 'd'].map((store) => pool.render(job(store, '/wait40')));
  assert.deepEqual((await Promise.all(others)).map((page) => page.kind), ['done', 'done', 'done']);
  const kinds = (await Promise.all(crowd)).map((page) => page.kind);
  // `b` found a free thread. The two after it cost the crowd its two newest.
  assert.deepEqual(kinds, [...Array(9).fill('done'), 'busy', 'busy']);
});

test('whoever leaves frees the place at once', async (t) => {
  const pool = await poolOf(t, { queuedPerStore: 1 });
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  const left = new AbortController();
  const under = pool.render(job('a', '/wait150'));
  const waiting = pool.render(job('a', '/hang'), left.signal);
  assert.equal((await pool.render(job('a', '/'))).kind, 'busy');
  left.abort();
  assert.deepEqual(await waiting, { kind: 'busy' });
  const next = pool.render(job('a', '/'));
  assert.equal((await under).kind, 'done');
  assert.equal((await next).kind, 'done');
  assert.deepEqual(await pool.render(job('a', '/'), left.signal), { kind: 'busy' });
});

test('only a few whole themes wait for one store, since each is held in memory', async (t) => {
  const pool = await poolOf(t, { checksPerStore: 2 });
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  const check = () => pool.ask({ ...job('a', '/wait40'), kind: 'install-check', limitMs: 400 });
  const checks = Array.from({ length: 4 }, check);
  const page = pool.render(job('a', '/'));
  assert.deepEqual((await Promise.all(checks)).map((one) => one.kind), ['done', 'done', 'done', 'busy']);
  assert.equal((await page).kind, 'done');
});

test('costly stores share what one of them would be given, and the cheap wait for none', async (t) => {
  const pool = await poolOf(t, { limitMs: 200, threads: 4 });
  for (let index = 0; index < 3; index++) await pool.render(job('good', '/'));
  // Four strangers at once take every thread there is, once.
  const first = ['w', 'x', 'y', 'z'].map((store) => pool.render(job(store, '/hang')));
  await Promise.all(first);
  // From then on they are known, and half the threads are out of their reach.
  const again = ['w', 'x', 'y', 'z', 'w', 'x', 'y', 'z'].map((store) => pool.render(job(store, '/hang')));
  for (let index = 0; index < 10; index++) {
    const started = performance.now();
    assert.equal((await pool.render(job('good', '/'))).kind, 'done');
    assert.ok(performance.now() - started < 150, `page ${index} waited ${Math.round(performance.now() - started)} ms`);
    await new Promise((done) => setTimeout(done, 30));
  }
  for (const page of again) assert.notEqual((await page).kind, 'done');
});

test('however many wait, nobody waits longer than the limit', async (t) => {
  const pool = await poolOf(t, { limitMs: 300, queueMs: 250, queued: 6 });
  // Both threads up, or a place more is free or taken.
  await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  const started = performance.now();
  const pages = Array.from({ length: 12 }, (_, index) =>
    pool.render(job(`s${index}`, '/hang')).then((outcome) => [outcome.kind, performance.now() - started]));
  const answers = await Promise.all(pages);
  // Two threads, six places in the queue, and four told at once.
  assert.equal(answers.filter(([kind, ms]) => kind === 'busy' && ms < 100).length, 4);
  assert.ok(answers.every(([, ms]) => ms < 1_000), `${answers.map(([, ms]) => Math.round(ms))}`);
});

test('stopping lets the page under way finish, and renders nothing after', async (t) => {
  const pool = await poolOf(t);
  const [under, , waiting] = ['/wait150', '/wait150', '/'].map((path, index) => pool.render(job(`s${index}`, path)));
  await pool.stop();
  assert.equal((await under).kind, 'done');
  assert.equal((await waiting).kind, 'busy');
  // Not null, which would have the page rendered on the thread that asked.
  assert.deepEqual(await pool.render(job('a', '/')), { kind: 'busy' });
});

test('stopping does not wait for a page that will not end', async (t) => {
  const pool = await poolOf(t, { limitMs: 60_000 });
  const hanging = pool.render(job('bad', '/hang'));
  const started = performance.now();
  await pool.stop();
  assert.ok(performance.now() - started < 5_000);
  assert.deepEqual(await hanging, { kind: 'busy' });
});

test('a free thread that knows the store is used again', async (t) => {
  const pool = await poolOf(t);
  // Both threads up: with one, `b` gets the thread that knew `a`, and rightly so.
  const [first, other] = await Promise.all([pool.render(job('a', '/wait80')), pool.render(job('b', '/wait80'))]);
  assert.notEqual(first.response.body, other.response.body);
  for (let index = 0; index < 5; index++) {
    assert.equal((await pool.render(job('b', '/'))).response.body, other.response.body);
    assert.equal((await pool.render(job('a', '/'))).response.body, first.response.body);
  }
});

test('whatever pages do, each answer is for the page that was asked, and a thread renders one at a time', async (t) => {
  const pool = await poolOf(t, { threads: 4, limitMs: 60, longestMs: 90, queueMs: 60_000 });
  const paths = ['/', '/wait3', '/', '/wait9', '/fail', '/', '/wait200', '/die', '/hang'];
  const pages = Array.from({ length: 90 }, (_, index) => {
    const store = `s${(index * 5) % 9}`;
    return pool.render(job(store, paths[index % paths.length])).then(
      (outcome) => ({ store, outcome }),
      (error) => assert.match(error.message, /the database said no/),
    );
  });
  const done = (await Promise.all(pages)).filter((page) => page?.outcome.kind === 'done');
  assert.ok(done.length >= 50, `${done.length} pages`);
  for (const { store, outcome } of done) assert.deepEqual(outcome.response.headers, { store, together: '1' });
});

test('there are never fewer than two threads', () => {
  assert.equal(renderThreadsFrom({}, 16, false), 2);
  assert.equal(renderThreadsFrom({}, 1, true), 2);
  assert.equal(renderThreadsFrom({}, 16, true), 4);
  assert.equal(renderThreadsFrom({ DF_RENDER_THREADS: '6' }, 2, true), 6);
  assert.equal(renderThreadsFrom({ DF_RENDER_THREADS: '1' }, 8, false), 2);
  assert.throws(() => new RenderPool({ file, threads: 1, limitMs: 1 }), /two threads/);
});
