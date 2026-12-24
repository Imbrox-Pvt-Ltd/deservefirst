/**
 * apps/api · tests/mysql-key.test.mjs
 * MySQL 8 keeps accepting the address an operator already has, with a warning
 * when that address is another machine.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createMysqlPool, unsafeKeyWarning } from '../dist/core/database/mysql-executor.js';

test('an address without any new ending may still sign in to MySQL 8', async () => {
  const pool = await createMysqlPool('mysql://a:b@db.internal/x');
  assert.equal(pool.pool.config.connectionConfig.allowPublicKeyRetrieval, true);
  await pool.end();
});

test('MySQL on another machine is warned about, and nothing else is', () => {
  assert.match(unsafeKeyWarning('db.internal', '8.4.3'), /db\.internal is not encrypted/);
  assert.match(unsafeKeyWarning('127.0.0.1.example.com', '8.0.36'), /not encrypted/);
  for (const here of ['127.0.0.1', 'localhost', '[::1]']) assert.equal(unsafeKeyWarning(here, '8.4.3'), null);
  assert.equal(unsafeKeyWarning('db.internal', '11.7.2-MariaDB'), null);
});
