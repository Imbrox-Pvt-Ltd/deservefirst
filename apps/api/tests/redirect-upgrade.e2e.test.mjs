/**
 * apps/api · tests/redirect-upgrade.e2e.test.mjs
 * A merchant's old redirects still work after the upgrade to this release.
 *
 * From the schema of the version before it, with paths stored the way that
 * version stored them: as typed or pasted, so letters of any script encoded,
 * half encoded or not at all. They are found by an index now, which knows one
 * spelling. `platform migrate` is what a merchant's database goes through, and
 * a visitor's request is the proof.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { migrate } from '../../../tools/platform-cli/src/migrate.mjs';
import { seed } from '../../../tools/platform-cli/src/seed.mjs';
import { askerOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, runApi } from './own-api.mjs';
import { ROOT, dropWorktreeDatabase, worktreeDatabase } from './stack.mjs';

const SUFFIX = '_redirup';
const US = 'seed-store-us';
const IN = 'seed-store-in';
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

/** id, store, path as the old version stored it, target. In the order they were made. */
const RULES = [
  ['r01', US, '/%e6%97%a5%e6%9c%ac 語', '/to/japanese'],
  ['r02', US, '/%d9%85%d8%b1حبا', '/to/arabic'],
  ['r03', US, '/при%d0%b2%d0%b5т', '/to/cyrillic'],
  ['r04', US, '/%61bout-us', '/to/about'],
  ['r05', US, '/caf\u0065\u0301', '/to/cafe'],
  ['r06', US, '/50% off', '/to/half'],
  // One address twice. Nothing was decoded, so a visitor got the encoded one.
  ['r11', US, '/été', '/to/typed'],
  ['r12', US, '/%c3%a9t%c3%a9', '/to/sent'],
  ['r13', US, '/old page', '/to/typed'],
  ['r14', US, '/old%20page', '/to/sent'],
  ['r15', US, '/%77inter', '/to/encoded'],
  ['r16', US, '/winter', '/to/plain'],
  // Neither is what a browser sends: the first.
  ['r21', US, '/%c3%bcber%6eacht', '/to/first'],
  ['r22', US, '/über%6eacht', '/to/second'],
  // The first leads to itself and never answered.
  ['r31', US, '/%6coop', '/loop'],
  ['r32', US, '/l%6fop', '/to/fine'],
  // Addresses the platform keeps. These never answered, and must not begin to.
  ['r35', US, '/c%61rt/old', '/to/nowhere'],
  ['r36', US, '/%63ollections', '/to/nowhere'],
  // Another store, the same address.
  ['r41', IN, '/%61bout-us', '/to/theirs'],
  ['r42', IN, '/%c3%a9t%c3%a9', '/to/their-summer'],
];
const DELETED = ['r99', US, '/%64eleted', '/to/nowhere'];

let api;
let pool;
let url;
let ask;

const goes = async (host, path) => {
  const { status, headers } = await ask(host, path);
  return status === 301 ? headers.location : status;
};

before(async () => {
  if (skip) return;
  url = await worktreeDatabase(SUFFIX);
  const name = new URL(url).pathname.slice(1);
  assert.ok(name.endsWith(SUFFIX), name);
  const admin = await createMysqlPool(url);
  await admin.query(`DROP DATABASE \`${name}\``);
  await admin.query(`CREATE DATABASE \`${name}\` CHARACTER SET utf8mb4`);
  await admin.end();

  // The first two migrations are the schema of the version before this release.
  const old = mkdtempSync(join(tmpdir(), 'df-redirects-'));
  mkdirSync(join(old, 'migrations'));
  for (const name of ['0001_baseline_schema.sql', '0002_baseline_catch_up.sql']) {
    cpSync(join(ROOT, 'migrations', name), join(old, 'migrations', name));
  }
  symlinkSync(join(ROOT, 'apps'), join(old, 'apps'));
  try {
    await migrate(old, { url });
  } finally {
    rmSync(old, { recursive: true });
  }
  pool = await createMysqlPool(url, 2);
  for (const [id, store, path, target] of [...RULES, DELETED]) {
    await pool.query(
      'INSERT INTO url_redirects (id, store_id, path, target, created_by_system, version, deleted_at) VALUES (?, ?, ?, ?, 0, 1, ?)',
      [id, store, path, target, id === DELETED[0] ? new Date() : null],
    );
  }
  const { applied } = await migrate(ROOT, { url });
  assert.ok(applied.includes('0037'));
  await seed(ROOT, { url });
  api = await runApi(url);
  ask = askerOf(api);
});
after(async () => {
  await api?.stop();
  await pool?.end();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

test('every old spelling sends a visitor where it did, or should have', { skip }, async () => {
  const wanted = {
    '/%E6%97%A5%E6%9C%AC%20%E8%AA%9E': '/to/japanese',
    '/%D9%85%D8%B1%D8%AD%D8%A8%D8%A7': '/to/arabic',
    '/%D0%9F%D1%80%D0%B8%D0%B2%D0%B5%D1%82': '/to/cyrillic',
    '/about-us': '/to/about',
    '/%61bout-us/': '/to/about',
    '/caf%C3%A9': '/to/cafe',
    '/50%25%20off': '/to/half',
    '/%C3%A9t%C3%A9': '/to/sent',
    '/old%20page': '/to/sent',
    '/winter': '/to/plain',
    '/%C3%BCbernacht': '/to/first',
    '/loop': '/to/fine',
    '/deleted': 404,
    // The cart itself, and not where the sleeping rule leads.
    '/cart/old': 200,
  };
  const got = {};
  for (const path of Object.keys(wanted)) got[path] = await goes('acme-us.localhost', path);
  assert.deepEqual(got, wanted);
});

test('another store keeps its own rules', { skip }, async () => {
  assert.equal(await goes('acme-in.localhost', '/about-us'), '/to/theirs');
  assert.equal(await goes('acme-in.localhost', '/%C3%A9t%C3%A9'), '/to/their-summer');
  assert.equal(await goes('acme-in.localhost', '/winter'), 404);
});

test('the rule that did not answer is deleted, not lost, and a second run changes nothing', { skip }, async () => {
  const rows = async () => (await pool.query('SELECT id, path, target, deleted_at FROM url_redirects ORDER BY id'))[0];
  const first = await rows();
  assert.equal(first.length, RULES.length + 1);
  assert.deepEqual(first.filter((row) => row.deleted_at).map(({ id }) => id), ['r11', 'r13', 'r15', 'r22', 'r31', 'r99']);
  assert.equal(first.find(({ id }) => id === 'r12').path, '/été');
  assert.equal(first.find(({ id }) => id === 'r35').path, '/c%61rt/old');
  assert.equal(first.find(({ id }) => id === 'r36').path, '/%63ollections');

  await pool.query("DELETE FROM schema_migrations WHERE version = '0037'");
  await migrate(ROOT, { url });
  assert.deepEqual(await rows(), first);
});
