/**
 * apps/api · tests/large-bodies.e2e.test.mjs
 * Files and other large bodies have a limit in number, over HTTP.
 *
 * An unfinished request is what takes a place, so most of these send the start
 * of a body and stop. Its own API: the places belong to the whole process.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';

const live = OWN_API_WANTED ? test : test.skip;
const MB = 1024 * 1024;
const PICTURE = Buffer.from('<svg viewBox="0 0 9 9"><path d="M0 0h1v1z"/></svg>');

let api;
const open = new Set();

/** A request; `body` is all of it, `start` only its beginning, left hanging. */
const send = (who, method, path, { body, start = Buffer.from('<svg>'), type = 'application/octet-stream', length } = {}) => {
  const request = http.request({
    host: '127.0.0.1', port: api.port, path: `/2026-01${path}`, method,
    headers: { cookie: who, 'content-type': type, 'content-length': length ?? body?.length ?? MB },
  });
  open.add(request);
  const answer = new Promise((resolve) => {
    request.on('response', (response) => {
      const parts = [];
      response.on('data', (part) => parts.push(part));
      response.on('end', () => resolve({
        status: response.statusCode, retryAfter: response.headers['retry-after'], ...JSON.parse(Buffer.concat(parts).toString()),
      }));
    });
    request.on('error', () => resolve({ status: 0 }));
    request.on('close', () => open.delete(request));
  });
  if (body) request.end(body);
  else request.write(start);
  return { answer, stop: () => request.destroy() };
};
const upload = (who, options) => send(who, 'POST', '/files/uploads?name=a.svg', options);
const settled = (sent, ms = 400) => Promise.race([sent.answer, new Promise((resolve) => setTimeout(resolve, ms, null))]);
/** Until `ask` says yes: a closed connection is noticed a moment later. */
const eventually = async (ask, ms = 5_000) => {
  for (const until = Date.now() + ms; Date.now() < until; await new Promise((r) => setTimeout(r, 50))) if (await ask()) return true;
  return false;
};

/** Somebody with an organisation and a store of their own. */
async function merchant(name) {
  const { ask, address } = people(api.url);
  const { data } = await ask(null, 'POST', '/auth/login', { email: address(name), intent: 'signup' });
  const made = await ask(null, 'POST', '/auth/login', {
    rid: data.rid, newPassword: 'a-perfectly-fine-passphrase', firstName: name, lastName: 'Builder',
  });
  const store = await ask(made.cookie, 'POST', '/stores', { name, handle: `${name}-${Date.now().toString(36)}`, type: 'live' });
  assert.ok(store.status < 300, JSON.stringify(store));
  const inside = await ask(made.cookie, 'POST', '/auth/switch-store', { storeId: store.data.id ?? store.data.storeId ?? store.data.store?.id });
  assert.equal(inside.status, 200, JSON.stringify({ store, inside }));
  return inside.cookie ?? made.cookie;
}

let one;
let two;
before(async () => {
  if (!OWN_API_WANTED) return console.log(`      (skipped: needs ${OWN_API_NEEDS})`);
  api = await startOwnApi('large');
  one = await merchant('first');
  two = await merchant('second');
  // Making a schema takes minutes when other suites make theirs.
}, { timeout: 600_000 });
after(async () => {
  for (const request of open) request.destroy();
  await api?.stop();
}, { timeout: 60_000 });

live('a fifth is told to wait before it is read, however it is sent, and a closed one makes room', async () => {
  const four = [1, 2, 3, 4].map(() => upload(one));
  for (const sent of four) assert.equal(await settled(sent), null, 'was not taken');

  for (const [method, path, options] of [
    ['POST', '/files/uploads?name=a.svg'],
    ['PUT', '/files/files/x/content?version=1'],
    ['POST', '/files/files', { type: 'application/json', start: '{' }],
    ['POST', '/storefront/editor/themes?name=x'],
    ['POST', '/storefront/url-redirects/import', { type: 'application/json', start: '{' }],
  ]) {
    const answer = await settled(send(one, method, path, options), 2_000);
    assert.ok(answer, `${method} ${path} waits for the rest of the body`);
    assert.equal(answer.status, 429, `${method} ${path}`);
    assert.equal(answer.retryAfter, '2');
    assert.equal(answer.errors[0].reason, 'error.rateLimited');
  }
  // Small ones are not counted, and nobody else is held up.
  assert.equal((await send(one, 'POST', '/files/files', { type: 'application/json', body: Buffer.from('{}') }).answer).status, 422);
  assert.equal((await upload(two, { body: PICTURE }).answer).status, 201);

  four[0].stop();
  assert.ok(await eventually(async () => (await upload(one, { body: PICTURE }).answer).status === 201));
  for (const sent of four) sent.stop();
});

live('a connection closed while we look up who it is leaves no place taken', { timeout: 60_000 }, async () => {
  const pool = await createMysqlPool(api.database);
  const lock = await pool.getConnection();
  try {
    // Nobody is recognised while this is held, so the closing certainly comes first.
    await lock.query('LOCK TABLES `sessions` WRITE');
    // As JSON: a file sent by itself ends its work when it finds nobody there, but this is never even begun.
    const four = [1, 2, 3, 4].map(() => send(one, 'POST', '/files/files', { type: 'application/json', start: '{' }));
    await new Promise((resolve) => setTimeout(resolve, 500));
    for (const sent of four) sent.stop();
    await new Promise((resolve) => setTimeout(resolve, 300));
  } finally {
    await lock.query('UNLOCK TABLES');
    lock.release();
    await pool.end();
  }
  assert.ok(await eventually(async () => (await upload(one, { body: PICTURE }).answer).status === 201), 'the places are still taken');
});

live('being told to wait for a place does not use up the rate', { timeout: 60_000 }, async () => {
  const third = await merchant('third');
  const four = [1, 2, 3, 4].map(() => upload(third));
  for (const sent of four) assert.equal(await settled(sent), null);
  // More refusals than the 120 the rate allows, and fewer at once than the API takes of one session.
  for (const times of [90, 60]) {
    for (let asked = 0; asked < times; asked += 1) assert.equal((await upload(third).answer).status, 429);
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
  for (const sent of four) sent.stop();
  await new Promise((resolve) => setTimeout(resolve, 200));
  // The seconds above would give back some twenty of a used-up rate, not this many.
  for (let sent = 0; sent < 40; sent += 1) assert.equal((await upload(third, { body: PICTURE }).answer).status, 201, `the ${sent + 1}th`);
});

live('a stranger gets no place, and is not read', async () => {
  const answer = await send('', 'POST', '/files/files', { type: 'application/json', start: '{', length: 20 * MB }).answer;
  assert.equal(answer.status, 401);
});

live('another store’s small picture does not wait for four heavy ones', { timeout: 120_000 }, async () => {
  const heavy = Buffer.from(`<svg>${'<g></g>'.repeat((19 * MB) / 7)}</svg>`);
  const alone = performance.now();
  assert.equal((await upload(one, { body: heavy }).answer).status, 201);
  const oneTakes = performance.now() - alone;

  let left = 4;
  const four = [1, 2, 3, 4].map(() => upload(one, { body: heavy }).answer.finally(() => { left -= 1; }));
  await new Promise((resolve) => setTimeout(resolve, oneTakes / 2));
  const answer = await upload(two, { body: PICTURE }).answer;
  assert.equal(answer.status, 201);
  assert.ok(left >= 2, `${left} of the four were still to come`);
  for (const sent of await Promise.all(four)) assert.equal(sent.status, 201, JSON.stringify(sent.errors));
});

live('somebody who sends nothing loses the place', { timeout: 60_000 }, async () => {
  const silent = upload(two);
  assert.equal(await settled(silent), null);
  assert.ok(await eventually(async () => (await settled(silent, 10))?.status === 0, 40_000), 'still connected');
});

live('a batch goes on for as long as it takes, and is told how long to wait', { timeout: 120_000 }, async () => {
  let held = 0;
  let arrived = 0;
  for (let sent = 0; sent < 140; sent += 1) {
    for (;;) {
      const answer = await upload(two, { body: PICTURE }).answer;
      if (answer.status === 201) break;
      assert.equal(answer.status, 429, JSON.stringify(answer));
      assert.ok(Number(answer.retryAfter) >= 1);
      held += 1;
      await new Promise((resolve) => setTimeout(resolve, answer.retryAfter * 1000));
    }
    arrived += 1;
  }
  assert.equal(arrived, 140);
  assert.ok(held > 0, 'the limit was never met');
});

live('an upload its sender breaks off is one line in the log, and no error', async () => {
  const fourth = await merchant('fourth');
  const from = api.output().length;
  const line = '[request] broken off by its sender: POST /2026-01/files/uploads';
  const lines = () => api.output().split('\n').filter((one) => one === line).length;
  const already = lines();
  for (let sent = 0; sent < 3; sent += 1) {
    const cut = upload(fourth);
    assert.equal(await settled(cut, 200), null);
    cut.stop();
  }
  assert.ok(await eventually(async () => lines() - already === 3), api.output().slice(from));
  assert.doesNotMatch(api.output(), /ERR_STREAM_PREMATURE_CLOSE|\n\s+at /);
});
