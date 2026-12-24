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
      const answer = answers.shift();
      this.responseText = JSON.stringify(answer);
      queueMicrotask(() => (answer === 'cut' ? this.onerror() : this.onload()));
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

/** Lets the pauses pass, as many seconds as it takes. */
async function through(t, result) {
  let done = false;
  void result.then(() => { done = true; });
  for (let second = 0; !done && second < 200; second += 1) {
    await new Promise((resolve) => setImmediate(resolve));
    t.mock.timers.tick(1_000);
  }
  return result;
}
/** What our own server says about an upload whose connection was cut. */
function outcomes(t, ...said) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const questions = [];
  t.mock.method(globalThis, 'fetch', async (url) => {
    questions.push(url);
    const next = said.shift();
    if (next === 'down') throw new TypeError('Failed to fetch');
    return Response.json(next);
  });
  return questions;
}

test('a cut upload that never all arrived goes again by itself', async (t) => {
  const questions = outcomes(t, 'down', { state: 'notStored' });
  answers = ['cut', taken];
  assert.deepEqual(await through(t, uploadFileBytes(upload())), { ok: true, data: { id: 'f' } });
  assert.equal(sent, 2);
  assert.match(questions[1], /^\/uploads\/s\?sent=[\w-]+$/);
});

test('one that did arrive is not sent twice: its answer is fetched', async (t) => {
  outcomes(t, { state: 'underWay' }, { state: 'answered', answer: JSON.stringify(taken) });
  answers = ['cut'];
  assert.deepEqual(await through(t, uploadFileBytes(upload())), { ok: true, data: { id: 'f' } });
  assert.equal(sent, 1);
});

test('when nobody knows, it is not sent again and the person is told', async (t) => {
  const questions = outcomes(t, { state: 'notKnown' }, { state: 'notKnown' });
  answers = ['cut', 'cut'];
  assert.equal((await through(t, uploadFileBytes(upload()))).reason, 'files.upload.notKnown');
  assert.equal(sent, 1);
  assert.equal((await through(t, uploadThemeArchive(upload({ handle: 'theme' })))).reason, 'themes.upload.notKnown');
  assert.match(questions[1], /^\/uploads\/theme\?sent=/);
  assert.equal(sent, 2);
});

test('our server losing the API: again when nothing was stored, never when it may have been', async (t) => {
  outcomes(t);
  answers = [refused('files.upload.network'), taken];
  assert.equal((await through(t, uploadFileBytes(upload()))).ok, true);
  answers = [refused('files.upload.notKnown')];
  assert.equal((await through(t, uploadFileBytes(upload()))).reason, 'files.upload.notKnown');
  assert.equal(sent, 3);
});

test('a connection that stays away is given up', async (t) => {
  outcomes(t);
  answers = Array.from({ length: 9 }, () => refused('files.upload.network'));
  assert.equal((await through(t, uploadFileBytes(upload()))).reason, 'files.upload.network');
  assert.equal(sent, 6);
});
