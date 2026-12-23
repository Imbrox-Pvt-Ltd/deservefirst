/**
 * Core · tenant-context/tests/shard-directory.test.mjs
 * The directory answers for a store that has never been used, and it does not
 * write a row to do so. Those two facts are the whole of Stage 1: placement is
 * reserved, sharding is not.
 *
 * A test that only checked `resolveShard` returned a string would still pass
 * if resolve wrote the row, which is the lazy-provisioning bug. So every
 * resolve assertion is paired with a row count.
 *
 * After a restart the in-memory map is empty. Resolve must reload
 * `provisioned: true` from the stored row, and still write nothing for a
 * store that has never been used.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  STAGE1_SHARD,
  attachShardDirectoryStore,
  closeShardDirectory,
  directoryHasRow,
  directoryRowCount,
  getRequestContext,
  jobContext,
  platformContext,
  provisionShard,
  requireStoreContext,
  resetShardDirectory,
  resolveShard,
  shardFor,
  shardKeyOf,
  storefrontContext,
  withRequestContext,
} from '../../../../dist/core/tenant-context/index.js';

const NEVER = `store-never-provisioned-${Date.now()}`;

test.beforeEach(() => {
  resetShardDirectory();
});

test.after(async () => {
  const url = process.env.DATABASE_URL ?? '';
  if (url.startsWith('mysql:')) {
    const { createMysqlPool, MysqlExecutor } = await import(
      '../../../../dist/core/database/mysql-executor.js'
    );
    const pool = await createMysqlPool(url);
    try {
      await new MysqlExecutor({ pool }).execute(
        'DELETE FROM `platform_settings` WHERE `handle` = ?',
        [`shard.dir.${NEVER}`],
      );
    } finally {
      await pool.end();
    }
  }
  await closeShardDirectory();
});

test('the shard key of a store is the store id', () => {
  assert.equal(shardKeyOf(NEVER), NEVER);
});

test('every store places on the single Stage 1 shard', () => {
  assert.equal(shardFor('store-a'), STAGE1_SHARD);
  assert.equal(shardFor('store-b'), STAGE1_SHARD);
  assert.equal(shardFor(NEVER), STAGE1_SHARD);
});

test('the directory resolves a store that has never been provisioned', async () => {
  const placement = await resolveShard(NEVER);

  assert.equal(placement.storeId, NEVER);
  assert.equal(placement.shardKey, STAGE1_SHARD);
  assert.equal(placement.provisioned, false);
  assert.equal(directoryRowCount(), 0, 'resolve must not allocate a directory row');
  assert.equal(await directoryHasRow(NEVER), false);
});

test('no row is written until the store is used', async () => {
  await resolveShard(NEVER);
  await resolveShard(NEVER);
  assert.equal(directoryRowCount(), 0);

  const used = await provisionShard(NEVER);
  assert.equal(used.provisioned, true);
  assert.equal(used.shardKey, STAGE1_SHARD);
  assert.equal(directoryRowCount(), 1);
  assert.equal(await directoryHasRow(NEVER), true);

  await provisionShard(NEVER);
  assert.equal(directoryRowCount(), 1, 'a second use must not write a second row');
});

test('after a restart, resolve reloads provisioned:true from the stored row', async () => {
  const rows = new Map();
  attachShardDirectoryStore({
    async read(storeId) {
      return rows.get(storeId) ?? null;
    },
    async write(placement) {
      rows.set(placement.storeId, {
        storeId: placement.storeId,
        shardKey: placement.shardKey,
        provisioned: true,
      });
    },
    async has(storeId) {
      return rows.has(storeId);
    },
  });

  try {
    await provisionShard(NEVER);
    assert.equal(rows.size, 1);

    // Process restart: memory is gone, the stored row is not.
    resetShardDirectory();
    assert.equal(directoryRowCount(), 0);

    const reloaded = await resolveShard(NEVER);
    assert.equal(reloaded.provisioned, true);
    assert.equal(reloaded.shardKey, STAGE1_SHARD);
    assert.equal(directoryRowCount(), 1, 'reload hydrates memory from the stored row');
    assert.equal(rows.size, 1, 'reload must not write a second row');

    const unused = `${NEVER}-unused`;
    const fresh = await resolveShard(unused);
    assert.equal(fresh.provisioned, false);
    assert.equal(rows.has(unused), false, 'resolve of a never-used store still writes nothing');
  } finally {
    attachShardDirectoryStore(null);
    rows.clear();
  }
});

test('binding a store context resolves the shard key and still writes no row', async () => {
  withRequestContext(
    {
      ...platformContext(),
      storeId: NEVER,
      shardKey: null,
    },
    () => {
      assert.equal(getRequestContext().shardKey, STAGE1_SHARD);
      assert.equal(getRequestContext().storeId, NEVER);
    },
  );
  assert.equal(directoryRowCount(), 0, 'naming a tenant is not yet using it');
  assert.equal((await resolveShard(NEVER)).provisioned, false);
});

test('a platform context stays unsharded', () => {
  withRequestContext(platformContext(), () => {
    assert.equal(getRequestContext().shardKey, null);
    assert.equal(getRequestContext().storeId, null);
  });
  assert.equal(directoryRowCount(), 0);
});

test('a storefront request is use: the context carries the shard and the row appears', async () => {
  const context = storefrontContext(NEVER);
  assert.equal(context.shardKey, STAGE1_SHARD);
  assert.equal(context.accessType, 'storefront');

  // provision is kicked off synchronously through the first await-free stretch
  // of `provisionShard`; memory records the row before persistence runs.
  assert.equal(directoryRowCount(), 1);
  assert.equal((await resolveShard(NEVER)).provisioned, true);
  await provisionShard(NEVER);
});

test('a job context resolves placement without pretending a shopper asked', () => {
  const context = jobContext(NEVER);
  assert.equal(context.shardKey, STAGE1_SHARD);
  assert.equal(context.actorType, 'system');
  assert.equal(directoryRowCount(), 0, 'constructing a job context is not the storefront being hit');
});

test('touching store data is use: the directory row appears', async () => {
  withRequestContext(
    {
      ...platformContext(),
      storeId: NEVER,
      shardKey: null,
    },
    () => {
      assert.equal(directoryRowCount(), 0, 'naming a tenant is not yet using it');
      requireStoreContext('shard-directory.proof');
    },
  );
  assert.equal(directoryRowCount(), 1);
  assert.equal((await resolveShard(NEVER)).provisioned, true);
  await provisionShard(NEVER);
});
