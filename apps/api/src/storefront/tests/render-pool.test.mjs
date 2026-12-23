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

test('a free thread that knows the store is used again', async (t) => {
  const pool = await poolOf(t);
  const first = await pool.render(job('a', '/'));
  await pool.render(job('b', '/'));
  assert.equal((await pool.render(job('a', '/'))).response.body, first.response.body);
});

test('there are never fewer than two threads', () => {
  assert.equal(renderThreadsFrom({}, 16, false), 2);
  assert.equal(renderThreadsFrom({}, 1, true), 2);
  assert.equal(renderThreadsFrom({}, 16, true), 4);
  assert.equal(renderThreadsFrom({ DF_RENDER_THREADS: '6' }, 2, true), 6);
  assert.equal(renderThreadsFrom({ DF_RENDER_THREADS: '1' }, 8, false), 2);
  assert.throws(() => new RenderPool({ file, threads: 1, limitMs: 1 }), /two threads/);
});
