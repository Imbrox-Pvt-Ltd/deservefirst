/**
 * Web · tests/upload-file.test.mjs
 * An upload the server puts off goes again by itself, and any other refusal
 * is told at once. The browser's request object is stood in for.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { uploadFileBytes, uploadThemeArchive } from '../lib/upload-file.ts';

let answers;
let sent;
const refused = (reason, seconds) => ({ data: null, errors: [{ code: 'x', detail: 'no', reason, params: { seconds } }] });
const taken = { data: { id: 'f' }, errors: [] };
const upload = (more) => ({ handle: 's', file: { name: 'a.png' }, ...more });

beforeEach(() => {
  sent = 0;
  globalThis.XMLHttpRequest = class {
    upload = {};
    open() {}
    setRequestHeader() {}
    abort() { this.onabort(); }
    send() {
      sent += 1;
      this.responseText = JSON.stringify(answers.shift());
      queueMicrotask(() => this.onload());
    }
  };
});
afterEach(() => { delete globalThis.XMLHttpRequest; });

test('too many, or a busy server, is waited out', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  answers = [refused('error.rateLimited', 2), refused('error.busy', 5), taken];
  const held = [];
  const result = uploadFileBytes(upload({ onHeld: (value) => held.push(value) }));
  for (const [seconds, times] of [[1.9, 1], [1.2, 2], [4, 2], [2.1, 3]]) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(seconds * 1000);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(sent, times);
  }
  assert.deepEqual(await result, { ok: true, data: { id: 'f' } });
  assert.deepEqual(held, [true, false, true, false]);
});

test('any other refusal is told at once', async () => {
  answers = [refused('files.error.svg')];
  assert.equal((await uploadFileBytes(upload())).reason, 'files.error.svg');
  assert.equal(sent, 1);
});

test('leaving the screen ends the wait', async () => {
  answers = [refused('error.busy', 1), taken];
  const leaving = new AbortController();
  const result = uploadFileBytes(upload({ signal: leaving.signal, onHeld: () => leaving.abort() }));
  assert.equal((await result).reason, 'files.upload.cancelled');
  assert.equal(sent, 1);
});

test('a theme waits too', async (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  answers = [refused('error.busy', 1), { data: { name: 'T', fileCount: 1, warnings: [] }, errors: [] }];
  const result = uploadThemeArchive(upload());
  await new Promise((resolve) => setImmediate(resolve));
  t.mock.timers.tick(2_000);
  assert.equal((await result).ok, true);
});
