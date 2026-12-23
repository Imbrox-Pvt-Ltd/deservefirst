/**
 * apps/api · tests/media-gate.e2e.test.mjs
 * When a store's public file addresses stop answering.
 *
 * Content needs Files, so an operator cannot turn Files off alone; the address
 * closes when both are off for the store, and when the store is suspended.
 * Another store's files go on answering throughout, or the switch would be too
 * wide.
 *
 * A store's own switch reaches its files within ten seconds, so this waits.
 * SKIPPED unless `API_TEST_URL` names a stack. It puts back every switch.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { apiBaseUrl } from './stack.mjs';

const BASE = apiBaseUrl();
const STORES = ['seed-store-us', 'seed-store-in'];
const JSON_TYPE = { 'content-type': 'application/json' };

async function call(cookie, method, path, body, type = JSON_TYPE) {
  const response = await fetch(`${BASE}/2026-01${path}`, {
    method,
    headers: { ...(cookie ? { cookie } : {}), ...(body === undefined ? {} : type) },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });
  const text = await response.text();
  return {
    status: response.status,
    data: text ? JSON.parse(text).data : null,
    cookie: response.headers.get('set-cookie')?.split(';')[0],
    text,
  };
}

async function signIn(email, storeId) {
  const { cookie } = await call(null, 'POST', '/auth/login', { email, password: 'a-perfectly-fine-passphrase' });
  if (!cookie || !storeId) return cookie;
  return (await call(cookie, 'POST', '/auth/switch-store', { storeId })).cookie ?? cookie;
}

/** Asks until the address answers with `status`, or the wait is clearly over. */
async function settles(url, status) {
  let response;
  for (const end = Date.now() + 15_000; Date.now() < end; ) {
    response = await fetch(url);
    if (response.status === status) return response;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.fail(`${url} answers ${response.status}, not ${status}`);
}

describe('a store whose files should not answer', { skip: BASE === null }, () => {
  const seats = [];
  const files = [];
  const toggle = (moduleId, enabled) =>
    call(seats[0], 'PUT', `/platform/store-modules/${moduleId}`, { enabled });

  before(async () => {
    for (const storeId of STORES) {
      const seat = await signIn('dev@acme.test', storeId);
      seats.push(seat);
      const made = await call(seat, 'POST', '/files/uploads?name=gate.txt', 'gate', {
        'content-type': 'application/octet-stream',
      });
      assert.equal(made.status, 201, made.text);
      files.push(made.data);
    }
  });
  after(async () => {
    await Promise.all(files.map((file, index) => call(seats[index], 'DELETE', `/files/files/${file.id}`)));
  });

  test('Content and Files both off: 404, not stored, and back when they return', async () => {
    assert.match((await settles(files[0].url, 200)).headers.get('cache-control'), /immutable/);
    try {
      for (const moduleId of ['content', 'files']) {
        const off = await toggle(moduleId, false);
        assert.equal(off.status, 200, off.text);
      }
      const closed = await settles(files[0].url, 404);
      assert.equal(closed.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(files[1].url)).status, 200);
    } finally {
      for (const moduleId of ['files', 'content']) assert.equal((await toggle(moduleId, true)).status, 200);
    }
    await settles(files[0].url, 200);
  });

  test('a suspended store: 503, not stored, and back when it is restored', async (t) => {
    const operator = await signIn('operator@deservefirst.test');
    const suspend = (on) =>
      call(operator, 'POST', `/platform/stores/${STORES[0]}/suspension`, { suspend: on, reason: 'File gate test' });
    const first = await suspend(true);
    if (first.status === 404) return t.skip('this build has no store suspension');
    assert.equal(first.status, 200, first.text);
    try {
      const closed = await settles(files[0].url, 503);
      assert.equal(closed.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(files[1].url)).status, 200);
    } finally {
      assert.equal((await suspend(false)).status, 200);
    }
    await settles(files[0].url, 200);
  });
});
