/**
 * Core · query/tests/undone.test.mjs
 * Work the database undid is done again; work it may have kept is not.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MysqlExecutor, isDatabaseUnavailable } from '../../../../dist/core/database/index.js';
import { mysqlDialect } from '../../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../../dist/core/query/index.js';

const failure = (code) => Object.assign(new Error(code), { code });

/** A pool whose connections fail as told, and that counts who is still out. */
function poolOf({ statements = [], commits = [] } = {}) {
  const log = [];
  let out = 0;
  const query = async () => {
    log.push('statement');
    const code = statements.shift();
    if (code) throw failure(code);
    return [{ affectedRows: 1 }];
  };
  return {
    log,
    out: () => out,
    query,
    async getConnection() {
      out += 1;
      return {
        query,
        beginTransaction: async () => void log.push('begin'),
        async commit() {
          log.push('commit');
          const code = commits.shift();
          if (code) throw failure(code);
        },
        rollback: async () => void log.push('rollback'),
        release: () => { out -= 1; },
      };
    },
  };
}
const queryOn = (pool) => new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
const write = (query) => query.table('things', { scope: 'none' }).where('id', '1').update({ name: 'x' });

for (const code of ['ER_LOCK_DEADLOCK', 'ER_CHECKREAD']) {
  test(`${code}: the whole transaction is begun again`, async () => {
    const pool = poolOf({ statements: [undefined, code] });
    const result = await queryOn(pool).transaction(async (tx) => {
      await write(tx);
      return write(tx);
    });
    assert.equal(result, 1);
    assert.deepEqual(pool.log, [
      'begin', 'statement', 'statement', 'rollback',
      'begin', 'statement', 'statement', 'commit',
    ]);
    assert.equal(pool.out(), 0);
  });
}

test('a statement of its own is sent again', async () => {
  const pool = poolOf({ statements: ['ER_LOCK_DEADLOCK', 'ER_LOCK_DEADLOCK'] });
  assert.equal(await write(queryOn(pool)), 1);
  assert.equal(pool.log.length, 3);
});

test('undone every time: it stops, and says to come back', async () => {
  const pool = poolOf({ statements: Array(50).fill('ER_LOCK_DEADLOCK') });
  await assert.rejects(queryOn(pool).transaction(write), isDatabaseUnavailable);
  assert.equal(pool.log.filter((entry) => entry === 'begin').length, 6);
  assert.equal(pool.out(), 0);
});

test('a lock not given in time is not waited for twice', async () => {
  const pool = poolOf({ statements: ['ER_LOCK_WAIT_TIMEOUT'] });
  await assert.rejects(queryOn(pool).transaction(write), isDatabaseUnavailable);
  assert.deepEqual(pool.log, ['begin', 'statement', 'rollback']);
});

test('nothing is repeated once the commit was sent, nor for any other error', async () => {
  const late = poolOf({ commits: ['ER_LOCK_DEADLOCK'] });
  await assert.rejects(queryOn(late).transaction(write), { code: 'ER_LOCK_DEADLOCK' });
  assert.deepEqual(late.log, ['begin', 'statement', 'commit']);

  const refused = poolOf({ statements: ['ER_DUP_ENTRY'] });
  await assert.rejects(queryOn(refused).transaction(write), { code: 'ER_DUP_ENTRY' });
  assert.deepEqual(refused.log, ['begin', 'statement', 'rollback']);
});
