/**
 * Core · tenant-context/tests/query-guard-insert.test.mjs
 * An INSERT is scoped by its column list, whatever its columns are called.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { QueryGuard, UnscopedQueryError } from '../../../../dist/core/tenant-context/index.js';

const guard = new QueryGuard({ storeScopedTables: ['entries'], enforce: true });

test('a column named values does not hide the store column after it', () => {
  for (const q of ['`', '"']) {
    const col = (name) => `${q}${name}${q}`;
    guard.assertScoped(
      `INSERT INTO ${col('entries')} (${col('id')}, ${col('values')}, ${col('store_id')}) VALUES (?, ?, ?)`,
    );
  }
});

test('an insert that names no store is still refused, even when the values mention one', () => {
  for (const sql of [
    'INSERT INTO `entries` (`id`, `values`) VALUES (?, ?)',
    "INSERT INTO `entries` (`id`, `values`) VALUES (?, 'store_id')",
    'INSERT INTO entries (id) values (store_id)',
  ]) {
    assert.throws(() => guard.assertScoped(sql), UnscopedQueryError, sql);
  }
});
