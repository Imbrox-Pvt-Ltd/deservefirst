/**
 * apps/api · tests/failed-write-log.e2e.test.mjs
 * What the log keeps of a write the database refuses.
 *
 * The driver hands back the whole statement with its values. A person who can
 * read the log may not be able to read the database, and logs travel further.
 * A trigger refuses the write, quoting what it refused, as a real one would.
 * Runs its own API and database.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';
import { ROOT, skipNote } from './stack.mjs';

const SKIP = OWN_API_WANTED ? false : 'needs a stack';
if (SKIP) console.log(skipNote('stack', OWN_API_NEEDS));

const run = Date.now().toString(36);
const PASSWORD = 'a-perfectly-fine-passphrase';
const HASH = /\$?(?:argon2|scrypt)[^\s]{6}|[0-9a-f]{64}/;

describe('a write the database refuses', { skip: SKIP, timeout: PREPARING_MS + 180_000 }, () => {
  let api, pool, said = '';

  before(async () => {
    api = await startOwnApi('failedlog', { MAIL_TRANSPORT: 'disabled' });
    for (const stream of [api.process.stdout, api.process.stderr]) stream.on('data', (part) => { said += part; });
    pool = await createMysqlPool(api.database);
  });
  after(async () => {
    await pool?.end();
    await api?.stop();
  });

  const post = async (path, body, cookie = '') => {
    const answer = await fetch(`${api.url}/2026-01${path}`, {
      method: 'POST', headers: { 'content-type': 'application/json', cookie }, body: JSON.stringify(body),
    });
    const text = await answer.text();
    return { status: answer.status, text, ...JSON.parse(text), cookie: /df_session=[^;]+/.exec(answer.headers.get('set-cookie') ?? '')?.[0] };
  };

  /** What was logged while every insert into this table fails. */
  async function refusing(table, quoted, work) {
    await pool.query('DROP TRIGGER IF EXISTS df_refused');
    await pool.query(
      `CREATE TRIGGER df_refused BEFORE INSERT ON \`${table}\` FOR EACH ROW
       BEGIN DECLARE why VARCHAR(128) DEFAULT LEFT(CONCAT('refused ', NEW.\`${quoted}\`), 128); SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = why; END`,
    );
    said = '';
    try {
      const answer = await work();
      // The answer may overtake what the process prints.
      await new Promise((resolve) => setTimeout(resolve, 300));
      return { answer, log: said };
    } finally {
      await pool.query('DROP TRIGGER IF EXISTS df_refused');
    }
  }

  const keepsNothing = (log, values) => {
    for (const value of [...values, PASSWORD]) assert.ok(!log.includes(value), `the log keeps ${value}`);
    assert.doesNotMatch(log, HASH);
  };

  const traceable = ({ answer, log }, table) => {
    assert.equal(answer.status, 500, answer.text);
    const line = log.split('\n').find((one) => one.includes('[error]'));
    assert.ok(line, log);
    assert.match(line, /ER_SIGNAL_EXCEPTION \(1644\)/);
    assert.match(line, new RegExp(`table ${table} · INSERT INTO .${table}. \\(.+\\) VALUES \\(\\?, …\\)`));
    assert.ok(line.includes(answer.meta.requestId), 'the number in the answer finds the line');
    assert.match(log, /\n\s+at .+dist\/.+\.js:\d+/, 'and the place in our code');
  };

  test('a page: neither its title nor its text', async () => {
    const { data } = await post('/auth/login', { email: 'dev@acme.test' });
    const { cookie } = await post('/auth/login', { rid: data.rid, email: 'dev@acme.test', password: PASSWORD });
    assert.equal((await post('/auth/switch-store', { storeId: 'seed-store-us' }, cookie)).status, 200);
    const seen = await refusing('pages', 'title', () =>
      post('/content/pages', { title: `TITLE-${run}`, body: `<p>it's TEXT-${run}</p>` }, cookie));
    traceable(seen, 'pages');
    keepsNothing(seen.log, [`TITLE-${run}`, `TEXT-${run}`]);
  });

  for (const [table, quoted] of [['users', 'email'], ['sessions', 'refresh_token_hash']]) {
    test(`signing up, refused at ${table}: no address, name or hash`, async () => {
      const email = `person-${table}-${run}@secret.test`;
      const { data } = await post('/auth/login', { email, intent: 'signup' });
      const seen = await refusing(table, quoted, () =>
        post('/auth/login', { rid: data.rid, newPassword: PASSWORD, firstName: `NAME-${run}`, lastName: 'x' }));
      traceable(seen, table);
      keepsNothing(seen.log, [email, `NAME-${run}`]);
    });
  }

  test('a command: no name or hash, and where it failed', async () => {
    const { answer } = await refusing('users', 'first_name', () => new Promise((resolve) => {
      execFile(process.execPath, [join(ROOT, 'tools/platform-cli/bin/platform.mjs'), 'operator:create', `op-${run}@secret.test`, `--name=NAME-${run} X`, '--add'],
        { cwd: ROOT, env: { ...process.env, DATABASE_URL: api.database } }, (error, out, err) => resolve({ code: error?.code, text: out + err }));
    }));
    assert.equal(answer.code, 1, answer.text);
    assert.match(answer.text, /ER_SIGNAL_EXCEPTION \(1644\) · table users/);
    keepsNothing(answer.text, [`NAME-${run}`]);
  });
});
