/**
 * Platform CLI · tests/create-operator.test.mjs
 * The first operator: who may be made one, what is recorded, and what is never
 * printed or stored.
 *
 * On a schema of its own, emptied first: "nobody can operate this platform" is
 * a statement about a whole database.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, beforeEach, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { createOperator } from '../src/create-operator.mjs';

const require = createRequire(import.meta.url);
const CLI = join(ROOT, 'tools/platform-cli/bin/platform.mjs');
const TABLES = ['users', 'organizations', 'roles', 'role_assignments', 'verification_tokens', 'operator_actions'];
const OWNER = 'owner@example.test';
const PASSPHRASE = 'four plain words here';

describe('operator:create', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let url;
  let pool;
  const rows = async (sql, values = []) => (await pool.query(sql, values))[0];
  const make = (email, options = {}) =>
    createOperator(ROOT, { email, url, webUrl: 'https://admin.example.test', ...options });

  before(async () => {
    url = await worktreeDatabase('_operator');
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    pool = await createMysqlPool(url);
  });
  beforeEach(async () => {
    for (const table of TABLES) await pool.query(`DELETE FROM \`${table}\``);
  });
  after(() => pool?.end());

  test('the name is stored as readers will see it, and an address is not a name', async () => {
    const result = await make(OWNER, { name: async () => '  Olive van  Dyke ' });
    assert.equal(result.named, true);
    const [user] = await rows('SELECT * FROM users');
    assert.deepEqual([user.first_name, user.last_name], ['Olive', 'van Dyke']);
    // Run again for a new link: a name already there is neither asked for nor replaced.
    await make(OWNER, { name: () => assert.fail('asked again') });

    assert.equal((await make('second@example.test', { add: true })).named, false);
    await assert.rejects(make('third@example.test', { add: true, name: async () => 'third@example.test' }), /email address/);
    assert.equal((await rows("SELECT * FROM users WHERE email = 'third@example.test'")).length, 0);
    // Without one so far, a second run may add it.
    await make('second@example.test', { add: true, name: async () => 'Sam' });
    assert.equal((await rows("SELECT * FROM users WHERE email = 'second@example.test'"))[0].first_name, 'Sam');
  });

  test('an empty platform gets an operator, a one-time link and an audit entry', async () => {
    const result = await make('Owner@Example.test');
    assert.equal(result.email, OWNER);

    const link = new URL(result.link);
    assert.equal(link.origin + link.pathname, 'https://admin.example.test/reset-password');
    const token = link.searchParams.get('token');
    const [stored] = await rows('SELECT * FROM verification_tokens');
    assert.equal(stored.token_hash, createHash('sha256').update(token).digest('hex'));

    const [user] = await rows('SELECT * FROM users');
    assert.equal(user.password_hash, null);
    const { SqlIdentityRepository } = require(join(ROOT, 'apps/api/dist/auth/infrastructure/index.js'));
    const { MysqlExecutor } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    const { mysqlDialect } = require(join(ROOT, 'apps/api/dist/core/list-engine/dialect.js'));
    const held = await new SqlIdentityRepository(new MysqlExecutor({ pool }), mysqlDialect).platformPermissionsFor(user.id);
    assert.ok(held.includes('platform.modules.manage'), held.join());

    const audit = await rows('SELECT * FROM operator_actions');
    assert.deepEqual([audit.length, audit[0].action, audit[0].subject_id], [1, 'user.operator_granted', user.id]);
    assert.ok(!JSON.stringify(audit).includes(token));
  });

  test('a second operator needs --add, and a refusal changes nothing', async () => {
    await make(OWNER);
    await assert.rejects(make('second@example.test'), /already has an operator \(owner@example\.test\).*--add/);
    assert.equal((await rows('SELECT id FROM users')).length, 1);

    await make('second@example.test', { add: true });
    assert.equal((await rows('SELECT DISTINCT user_id FROM role_assignments')).length, 2);
    assert.equal((await rows('SELECT id FROM roles')).length, 1);
  });

  test('a lost link is replaced, and the first one stops working', async () => {
    await make(OWNER);
    assert.ok((await make(OWNER)).link);
    const states = (await rows('SELECT status FROM verification_tokens')).map(({ status }) => status).sort();
    assert.deepEqual(states, ['pending', 'revoked']);
    assert.equal((await rows('SELECT id FROM role_assignments')).length, 1);
  });

  test('a typed password is checked, hashed and leaves no link', async () => {
    await assert.rejects(make(OWNER, { password: async () => 'short' }), /at least/);
    assert.equal((await rows('SELECT id FROM users')).length, 0);

    assert.equal((await make(OWNER, { password: async () => PASSPHRASE })).link, null);
    const [user] = await rows('SELECT password_hash FROM users');
    const { verifyPassword } = require(join(ROOT, 'apps/api/dist/auth/domain/index.js'));
    assert.ok(await verifyPassword(PASSPHRASE, user.password_hash));
    await assert.rejects(make(OWNER, { add: true }), /already an operator/);
  });

  test('an account keeps its password, and an unconfirmed or suspended one is refused', async () => {
    const account = (verified, status) =>
      pool.query(
        'INSERT INTO users (id, email, status, password_hash, email_verified_at) VALUES (?, ?, ?, ?, ?)',
        ['u1', OWNER, status, 'their-own-hash', verified],
      );
    await account(null, 'active');
    await assert.rejects(make(OWNER), /never confirmed\. That person signs in themselves.*start fresh” is the right answer\. Then run this again\./);
    await pool.query('DELETE FROM users');
    await account(new Date(), 'suspended');
    await assert.rejects(make(OWNER), /suspended/);
    await pool.query('DELETE FROM users');
    assert.equal((await rows('SELECT id FROM role_assignments')).length, 0);

    await account(new Date(), 'active');
    assert.equal((await make(OWNER, { password: () => assert.fail('nobody needs to be asked') })).link, null);
    assert.equal((await rows('SELECT password_hash FROM users'))[0].password_hash, 'their-own-hash');
  });

  test('a password on the command line is refused and not repeated', async () => {
    for (const extra of [`--password=${PASSPHRASE}`, PASSPHRASE]) {
      const run = spawnSync(process.execPath, [CLI, 'operator:create', OWNER, extra], {
        encoding: 'utf8',
        env: { ...process.env, DATABASE_URL: url },
      });
      assert.equal(run.status, 1);
      assert.ok(!`${run.stdout}${run.stderr}`.includes(PASSPHRASE));
    }
    assert.equal((await rows('SELECT id FROM users')).length, 0);
  });
});
