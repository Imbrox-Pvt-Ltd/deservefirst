/**
 * Core · platform/tests/shard-directory-store.test.mjs
 * The durable half of lazy provisioning: a resolve leaves `platform_settings`
 * untouched, and the first use writes exactly one directory row. After a
 * restart, resolve reloads `provisioned: true` from that stored row.
 *
 * Skips when DATABASE_URL is unset, for the same reason the MySQL integration
 * suite does: a suite that writes must be told where.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createMysqlPool, MysqlExecutor } from '../../../../dist/core/database/mysql-executor.js';
import {
  directoryHandle,
  openMysqlShardDirectoryStore,
} from '../../../../dist/core/platform/shard-directory-store.js';
import {
  STAGE1_SHARD,
  attachShardDirectoryStore,
  closeShardDirectory,
  directoryHasRow,
  provisionShard,
  resetShardDirectory,
  resolveShard,
} from '../../../../dist/core/tenant-context/index.js';

const url = process.env.DATABASE_URL ?? '';
const STORE = `store-shard-dir-${Date.now()}`;

test('mysql directory writes no row on resolve and one row on use', { skip: !url.startsWith('mysql:') }, async () => {
  resetShardDirectory();
  const opened = await openMysqlShardDirectoryStore(url);
  attachShardDirectoryStore(opened.store);

  const pool = await createMysqlPool(url);
  const executor = new MysqlExecutor({ pool });
  const handle = directoryHandle(STORE);

  try {
    await executor.execute('DELETE FROM `platform_settings` WHERE `handle` = ?', [handle]);

    const placement = await resolveShard(STORE);
    assert.equal(placement.shardKey, STAGE1_SHARD);
    assert.equal(placement.provisioned, false);

    const before = await executor.query(
      'SELECT `handle` FROM `platform_settings` WHERE `handle` = ?',
      [handle],
    );
    assert.equal(before.length, 0, 'resolve must not insert a directory row');
    assert.equal(await directoryHasRow(STORE), false);

    await provisionShard(STORE);

    const after = await executor.query(
      'SELECT `handle`, `value` FROM `platform_settings` WHERE `handle` = ?',
      [handle],
    );
    assert.equal(after.length, 1);
    assert.equal(await directoryHasRow(STORE), true);

    await provisionShard(STORE);
    const again = await executor.query(
      'SELECT `handle` FROM `platform_settings` WHERE `handle` = ?',
      [handle],
    );
    assert.equal(again.length, 1, 'use is idempotent');

    // Restart: memory is empty, the MySQL row is not. Resolve reloads it.
    resetShardDirectory();
    const reloaded = await resolveShard(STORE);
    assert.equal(reloaded.provisioned, true);
    assert.equal(reloaded.shardKey, STAGE1_SHARD);
    const afterReload = await executor.query(
      'SELECT `handle` FROM `platform_settings` WHERE `handle` = ?',
      [handle],
    );
    assert.equal(afterReload.length, 1, 'reload must not write a second row');
  } finally {
    try {
      await executor.execute('DELETE FROM `platform_settings` WHERE `handle` = ?', [handle]);
    } catch {
      // The table may be absent; closing the pool still has to happen.
    }
    await pool.end();
    await opened.close();
    await closeShardDirectory();
    resetShardDirectory();
  }
});
