/**
 * apps/api · tests/mysql-key.test.mjs
 * When MySQL 8 may send its key over a connection that is not encrypted.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mayAskForKey } from '../dist/core/database/mysql-executor.js';

test('only on this machine, or where the operator says so', () => {
  const may = (url) => mayAskForKey(new URL(url));
  for (const here of ['mysql://a:b@127.0.0.1:3306/x', 'mysql://a:b@localhost/x', 'mysql://a:b@[::1]/x']) assert.equal(may(here), true, here);
  assert.equal(may('mysql://a:b@db.internal/x'), false);
  assert.equal(may('mysql://a:b@127.0.0.1.example.com/x'), false);
  assert.equal(may('mysql://a:b@db.internal/x?allowPublicKeyRetrieval=true'), true);
});
