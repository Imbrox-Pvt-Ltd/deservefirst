/**
 * core · tests/second-connection.test.mjs
 * A transaction that asks the pool for another connection is found, and one
 * that does not is left alone.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { joinable, MysqlExecutor } from '../../../dist/core/database/index.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';

const answer = async () => [[], []];
const done = async () => {};
const connection = {
  query: answer, execute: answer, beginTransaction: done, commit: done, rollback: done, release() {}, destroy() {},
};
const pool = { query: answer, execute: answer, getConnection: async () => connection };
const query = new Query(joinable(new MysqlExecutor({ pool })), mysqlDialect, { storeScopedTables: [] });
const read = (from) => from.table('users', { scope: 'none' }).where('id', 'u').get();

const NAME = 'DF_SECOND_CONNECTION';
const before = process.env[NAME];
beforeEach(() => { process.env[NAME] = 'refuse'; });
afterEach(() => {
  if (before === undefined) delete process.env[NAME];
  else process.env[NAME] = before;
});

test('beside its own transaction nothing is read and no other one begun', async () => {
  const refused = { name: 'SecondConnectionError' };
  await assert.rejects(query.transaction(() => read(query)), refused);
  await assert.rejects(query.transaction(() => query.transaction((tx) => read(tx))), refused);
});

test('through it, in joined work, and after it everything is', async () => {
  let later;
  await query.transaction(async (tx) => {
    await read(tx);
    later = new Promise((resolve) => setImmediate(resolve)).then(() => read(query));
  });
  await later;
  await query.together(() => read(query));
  await read(query);
});

test('a running installation writes it down and goes on', async (t) => {
  process.env[NAME] = '';
  const said = t.mock.method(console, 'error', () => {});
  await query.transaction(() => read(query));
  assert.equal(said.mock.callCount(), 1);
  assert.match(String(said.mock.calls[0].arguments[1]), /second connection/);
});
