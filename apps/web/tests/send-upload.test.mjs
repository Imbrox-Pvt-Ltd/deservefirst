/**
 * Web · tests/send-upload.test.mjs
 * An upload passes through without staying: what this process holds does not
 * grow with the size of the file, and it takes no more than the API is taking.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { after, before, test } from 'node:test';

import { AnswerLostError, sendUpload, whenNotKnownWho } from '../lib/send-upload.ts';

const MB = 1024 * 1024;
let server;
let target;
let answer;

before(async () => {
  server = createServer((request, response) => answer(request, response));
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  target = `http://127.0.0.1:${server.address().port}/`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});

/** A body made as it is asked for, saying how much has been taken. */
function body(megabytes) {
  const state = { taken: 0, cancelled: false, held: 0 };
  const stream = new ReadableStream({
    pull(to) {
      if (state.taken >= megabytes * MB) return to.close();
      state.taken += 64 * 1024;
      state.held = Math.max(state.held, process.memoryUsage().arrayBuffers);
      to.enqueue(new Uint8Array(64 * 1024));
    },
    cancel() { state.cancelled = true; },
  });
  return { state, stream };
}
const count = async (request) => {
  let size = 0;
  for await (const piece of request) size += piece.length;
  return size;
};

test('three uploads at once hold a fraction of what passes', async () => {
  answer = async (request, response) => response.writeHead(201).end(String(await count(request)));
  const before = process.memoryUsage().arrayBuffers;
  const uploads = [1, 2, 3].map(() => body(200));
  const answers = await Promise.all(uploads.map(({ stream }) => sendUpload(target, 'POST', { 'x-a': '1' }, stream)));
  assert.deepEqual(answers.map(({ status, text }) => [status, Number(text)]), Array(3).fill([201, 200 * MB]));
  const held = Math.max(...uploads.map(({ state }) => state.held)) - before;
  assert.ok(held < 100 * MB, `held ${Math.round(held / MB)} MB of 600`);
});

test('an API that stops reading stops the upload', async () => {
  let reading;
  answer = (request, response) => {
    reading = async () => response.end(String(await count(request)));
  };
  const { state, stream } = body(100);
  const sent = sendUpload(target, 'PUT', {}, stream);
  await new Promise((resolve) => setTimeout(resolve, 500));
  assert.ok(state.taken < 10 * MB, `took ${Math.round(state.taken / MB)} MB with nobody reading`);
  await reading();
  assert.equal(Number((await sent).text), 100 * MB);
});

test('a refusal half way is the answer, and silence or a lost browser is an error', async () => {
  answer = (request, response) => {
    request.once('data', () => response.writeHead(422).end('too large'));
    request.resume();
  };
  assert.deepEqual(await sendUpload(target, 'POST', {}, body(50).stream), { status: 422, text: 'too large' });
  answer = () => undefined;
  await assert.rejects(sendUpload(target, 'POST', {}, null, 100), /quiet/);
  let aborted;
  const gone = new Promise((resolve) => { aborted = resolve; });
  answer = (request) => { request.on('error', aborted).resume(); };
  const broken = new ReadableStream({
    start(to) { to.enqueue(new Uint8Array(10)); setTimeout(() => to.error(new Error('browser left')), 50); },
  });
  await assert.rejects(sendUpload(target, 'POST', {}, broken), /browser left/);
  await gone;
});

test('a question about who is asking that was not answered is a pause, never "signed out"', () => {
  const often = whenNotKnownWho({ status: 429, params: { seconds: 4 } });
  assert.deepEqual([often.status, often.error.reason, often.error.params], [429, 'error.rateLimited', { seconds: 4 }]);
  const busy = whenNotKnownWho({ status: 503 });
  assert.deepEqual([busy.status, busy.error.reason, busy.error.params], [503, 'error.busy', { seconds: 3 }]);
  for (const other of [{ status: 500 }, new Error('fetch failed'), undefined]) {
    assert.deepEqual([whenNotKnownWho(other).status, whenNotKnownWho(other).error.reason], [502, 'files.upload.network']);
  }
});

test('a lost answer is told apart from a file that never all arrived', async () => {
  answer = async (request) => { await count(request); request.socket.destroy(); };
  await assert.rejects(sendUpload(target, 'POST', {}, body(1).stream), AnswerLostError);
  answer = (request) => { request.once('data', () => request.socket.destroy()); };
  await assert.rejects(sendUpload(target, 'POST', {}, body(50).stream), (error) => !(error instanceof AnswerLostError));
  // Nobody listens there.
  await assert.rejects(sendUpload('http://127.0.0.1:1/', 'POST', {}, body(1).stream), (error) => !(error instanceof AnswerLostError));
});
