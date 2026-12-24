/**
 * apps/api · tests/shutdown.e2e.test.mjs
 * Told to stop, the API refuses what is new, finishes what it has begun, and is
 * gone in the time docs/LAUNCH.md states, whatever will not end.
 *
 * One server after another on a schema of their own.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, describe, test } from 'node:test';

import { HANG, askerOf, before as atTheTop, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, runApi, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';
import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { FINISH_MS, GIVE_UP_MS as GONE_MS } from '../dist/core/graceful-stop.js';

const MEGABYTE = 1024 * 1024;
/** In every name, because the schema outlives the run. */
const run = randomBytes(4).toString('hex');
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
/** An MP4 by its first bytes, which is what the library looks at. */
const video = (size) => Buffer.concat([Buffer.from('00000018667479706d703432000000006d70343269736f6d', 'hex'), randomBytes(size)]);

test('the guide gives the service longer than the API takes', () => {
  const guide = readFileSync(join(ROOT, 'docs/LAUNCH.md'), 'utf8');
  const units = [...guide.matchAll(/^TimeoutStopSec=(\d+)$/gm)].map((found) => Number(found[1]) * 1000);
  assert.ok(units.length > 0);
  for (const allowed of units) assert.ok(allowed > GONE_MS, `${allowed} ms`);
});

describe('stopping the API', { skip: OWN_API_WANTED ? false : `set ${OWN_API_NEEDS}` }, () => {
  let api;
  let pool;
  let folder;
  let env;
  const open = new Set();

  before(async () => {
    folder = mkdtempSync(join(tmpdir(), 'df-stop-'));
    env = { STORAGE_ROOT: join(folder, 'files'), STORAGE_SPOOL_DIR: join(folder, 'waiting'), DF_THEME_ROOT: join(folder, 'themes') };
    api = await startOwnApi('_stopping', env);
    pool = await createMysqlPool(api.database);
  });
  afterEach(() => {
    for (const socket of open) socket.destroy();
    open.clear();
  });
  after(async () => {
    api?.process.kill('SIGKILL');
    await pool?.end();
    if (folder) rmSync(folder, { recursive: true, force: true });
  });

  /** A server that has not been told to stop yet. */
  const fresh = async (more = {}) => {
    if (api.process.exitCode !== null || api.process.signalCode !== null || Object.keys(more).length > 0) {
      api.process.kill('SIGKILL');
      api = await runApi(api.database, { ...env, ...more });
    }
    return merchantOf(askerOf(api), { storeId: 'seed-store-us' });
  };
  /** Tells it to stop, and says how and how fast it went. */
  const leave = () => {
    const from = performance.now();
    const gone = new Promise((resolve) => {
      const late = setTimeout(() => api.process.kill('SIGKILL'), GONE_MS + 10_000);
      api.process.once('exit', (code, signal) => {
        clearTimeout(late);
        resolve({ code: signal ?? code, ms: performance.now() - from });
      });
    });
    api.process.kill('SIGTERM');
    return gone;
  };
  /** A connection written by hand, so it can be left as it is. */
  const dial = async (...head) => {
    const socket = net.connect(api.port, '127.0.0.1');
    open.add(socket);
    socket.on('error', () => {});
    let heard = '';
    socket.on('data', (piece) => { heard += piece.toString('latin1'); });
    await new Promise((resolve) => socket.once('connect', resolve));
    if (head.length > 0) socket.write(`${['', ...head].join('\r\n').slice(2)}\r\nhost: 127.0.0.1\r\n\r\n`);
    return { socket, heard: () => heard };
  };
  const uploading = (cookie, name, size) =>
    dial(`POST /2026-01/files/uploads?name=${name} HTTP/1.1`, `cookie: ${cookie}`, 'content-type: application/octet-stream', `content-length: ${size}`);
  const filesNamed = async (name) => (await pool.query('SELECT id FROM files WHERE name = ?', [name]))[0].length;
  const refused = () =>
    fetch(`${api.url}/health`).then((answer) => assert.equal(answer.status, 503), (error) => assert.equal(error.cause?.code, 'ECONNREFUSED'));

  test('with nothing to do, it is gone at once', async () => {
    await fresh();
    const { code, ms } = await leave();
    assert.equal(code, 0, api.output());
    assert.ok(ms < 3_000, `${Math.round(ms)} ms`);
  });

  test('connections that are only open do not hold it', async () => {
    await fresh();
    const kept = await dial('GET /health HTTP/1.1');
    await dial();
    // Refused before it was read, with most of it never sent.
    const turnedAway = await uploading('', 'x.mp4', 30 * MEGABYTE);
    turnedAway.socket.write(video(1_000));
    await wait(300);
    assert.match(turnedAway.heard(), /^HTTP\/1\.1 4/);
    assert.match(kept.heard(), /^HTTP\/1\.1 200/);
    const { code, ms } = await leave();
    assert.equal(code, 0, api.output());
    assert.ok(ms < 3_000, `${Math.round(ms)} ms`);
  });

  test('an upload under way is finished, a second signal changes nothing, and what is new is refused', async () => {
    const { session } = await fresh();
    const file = video(2 * MEGABYTE);
    const { socket, heard } = await uploading(session(), `${run}-finishes.mp4`, file.length);
    socket.write(file.subarray(0, MEGABYTE));
    await wait(500);
    const gone = leave();
    await wait(700);
    api.process.kill('SIGTERM');
    api.process.kill('SIGINT');
    await wait(700);
    await refused();
    socket.write(file.subarray(MEGABYTE));
    const { code, ms } = await gone;
    assert.equal(code, 0, api.output());
    assert.ok(ms < 6_000, `kept waiting by a connection with nothing left to say: ${Math.round(ms)} ms`);
    assert.match(heard(), /^HTTP\/1\.1 20/);
    assert.equal(await filesNamed(`${run}-finishes.mp4`), 1);
  });

  test('an upload and a download that do not end are cut off, and leave nothing half-written', async () => {
    const { session } = await fresh();
    const stored = video(40 * MEGABYTE);
    const sent = await uploading(session(), 'large.mp4', stored.length);
    sent.socket.write(stored);
    for (let i = 0; i < 100 && !sent.heard(); i += 1) await wait(100);
    const { data: { url } } = JSON.parse(sent.heard().slice(sent.heard().indexOf('{')));
    const { pathname, search } = new URL(url, api.url);
    const slow = await dial(`GET ${pathname}${search} HTTP/1.1`);
    await new Promise((resolve) => slow.socket.once('data', resolve));
    slow.socket.pause();
    assert.match(slow.heard(), /^HTTP\/1\.1 200/);

    const stalled = await uploading(session(), `${run}-stalls.mp4`, 30 * MEGABYTE);
    stalled.socket.write(video(MEGABYTE));
    await wait(800);
    assert.equal(readdirSync(env.STORAGE_SPOOL_DIR).length, 1, 'it is waiting on disk');

    const { code, ms } = await leave();
    assert.equal(code, 0, api.output());
    assert.ok(ms > FINISH_MS - 1_000 && ms < GONE_MS, `${Math.round(ms)} ms`);
    assert.match(api.output(), /\[stop\] cut off 2 request/, 'it says what it cut off');
    assert.deepEqual(readdirSync(env.STORAGE_SPOOL_DIR), []);
    assert.equal(await filesNamed(`${run}-stalls.mp4`), 0);
  });

  test('a page that never ends is answered, and does not hold it', async () => {
    const { install, admin } = await fresh();
    const theme = await install({ 'sections/featured-posts.liquid': atTheTop(HANG) });
    assert.equal(theme.status, 200, theme.text);
    const { data } = await admin('GET', `/storefront/editor/themes/${theme.data.themeId}/preview`);
    const url = new URL(data.url);
    const page = askerOf(api)('acme-us.localhost', `${url.pathname}${url.search}`);
    await wait(500);
    const { code, ms } = await leave();
    assert.equal((await page).status, 503);
    assert.equal(code, 0, api.output());
    assert.ok(ms < 8_000, `${Math.round(ms)} ms`);
  });

  test('an email waiting to be tried again waits for the next start', async () => {
    const busy = net.createServer((socket) => { socket.on('error', () => {}); socket.end('421 busy, later\r\n'); });
    await new Promise((resolve) => busy.listen(0, '127.0.0.1', resolve));
    try {
      const { admin } = await fresh({ MAIL_TRANSPORT: 'smtp', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(busy.address().port), SMTP_TLS: 'none', MAIL_FROM_EMAIL: 'no-reply@shop.test', WEB_PUBLIC_URL: 'http://127.0.0.1:1' });
      await pool.query('DELETE FROM mail_messages');
      await admin('POST', '/auth/forgot-password', { email: 'dev@acme.test' });
      await wait(1_500);
      const { code, ms } = await leave();
      assert.equal(code, 0, api.output());
      assert.ok(ms < 5_000, `${Math.round(ms)} ms`);
      const [rows] = await pool.query('SELECT status, attempts FROM mail_messages');
      assert.deepEqual(rows.map((row) => [row.status, Number(row.attempts)]), [['pending', 1]]);
    } finally {
      busy.close();
    }
  });

  test('a job under way is finished', async () => {
    await fresh();
    const holder = await pool.getConnection();
    try {
      await holder.query('LOCK TABLES pages WRITE');
      const held = async () =>
        (await holder.query('SHOW PROCESSLIST'))[0].some((row) => row.db === new URL(api.database).pathname.slice(1) && /lock/i.test(row.State ?? ''));
      for (let i = 0; i < 90 && !(await held()); i += 1) await wait(500);
      assert.ok(await held(), 'a job is waiting for the table');
      const gone = leave();
      await wait(3_000);
      await holder.query('UNLOCK TABLES');
      const { code, ms } = await gone;
      assert.equal(code, 0, api.output());
      assert.ok(ms > 2_900 && ms < 6_000, `${Math.round(ms)} ms`);
      assert.doesNotMatch(api.output(), /failed|\[stop\]/);
    } finally {
      await holder.query('UNLOCK TABLES');
      holder.release();
    }
  });

  test('a port that somebody else took is given up, whatever answers on it', async () => {
    let asked = 0;
    const stranger = createServer((_request, response) => { asked += 1; response.end('{}'); });
    await new Promise((resolve) => stranger.listen(0, '127.0.0.1', resolve));
    const { port } = stranger.address();
    const own = await runApi(api.database, env, port);
    try {
      assert.notEqual(own.port, port);
      assert.match(own.output(), new RegExp(`API listening on 127\\.0\\.0\\.1:${own.port} `));
      assert.equal(asked, 0, 'the stranger was taken for the API');
    } finally {
      await own.stop();
      stranger.close();
    }
  });

  test('a suite whose API ends by itself fails at once', () => {
    const suite = `
      const { runApi } = await import(${JSON.stringify(join(ROOT, 'apps/api/tests/own-api.mjs'))});
      const api = await runApi(${JSON.stringify(api.database)}, ${JSON.stringify(env)});
      process.kill(api.process.pid, 'SIGKILL');
      setTimeout(() => process.exit(0), 10_000);`;
    const { status, stderr } = spawnSync(process.execPath, ['--input-type=module', '-e', suite], { cwd: ROOT, encoding: 'utf8', timeout: 90_000 });
    assert.equal(status, 1, stderr);
    assert.match(stderr, /The API of this suite ended by itself \(SIGKILL\)/);
  });

  test('a query that never returns: it goes by force, in time, and says why', async () => {
    await fresh();
    const holder = await pool.getConnection();
    try {
      await holder.query('LOCK TABLES users WRITE');
      fetch(`${api.url}/2026-01/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"dev@acme.test"}' }).catch(() => {});
      await wait(500);
      const { code, ms } = await leave();
      assert.equal(code, 1, api.output());
      assert.ok(ms < GONE_MS + 1_000, `${Math.round(ms)} ms`);
      assert.match(api.output(), /\[stop\] .*by force.*request/s);
    } finally {
      await holder.query('UNLOCK TABLES');
      holder.release();
    }
  });
});
