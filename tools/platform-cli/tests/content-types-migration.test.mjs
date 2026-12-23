/**
 * Platform CLI · tests/content-types-migration.test.mjs
 * What a store already had in its content types is still there after 0022 to
 * 0028, reads the same, and follows the new rule about handles.
 *
 * On a database made by the migrations alone, stopped at 0021 and given rows.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { migrate } from '../src/migrate.mjs';

const require = createRequire(import.meta.url);

describe('content types across the upgrade', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let before21;
  let pool;
  const rows = async (sql) => (await pool.query(sql))[0];

  before(async () => {
    const url = await worktreeDatabase('_types');
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    pool = await createMysqlPool(url);
    const tables = (await pool.query('SHOW TABLES'))[0].map((row) => String(Object.values(row)[0]));
    for (const table of tables) await pool.query(`DROP TABLE \`${table}\``);

    // The same checkout with fewer migrations: what a store runs today.
    before21 = mkdtempSync(join(tmpdir(), 'df-migrations-'));
    cpSync(join(ROOT, 'migrations'), join(before21, 'migrations'), { recursive: true });
    for (const name of readdirSync(join(before21, 'migrations'))) {
      if (name > '0022') rmSync(join(before21, 'migrations', name));
    }
    symlinkSync(join(ROOT, 'apps'), join(before21, 'apps'));
    await migrate(before21, { url });

    await pool.query(
      'INSERT INTO `metaobject_definitions` (`id`, `store_id`, `handle`, `type`, `name`, `fields`, `display_name_key`) VALUES ' +
        "('d1', 's1', 'author', 'author', 'Author', '[]', 'name'), ('d2', 's1', 'event', 'event', 'Event', '[]', NULL)",
    );
    await pool.query(
      'INSERT INTO `metaobject_entries` (`id`, `store_id`, `handle`, `definition_id`, `values`, `status`, `created_at`) VALUES ' +
        `('e1', 's1', 'ada', 'd1', '{"name":"Ada \\\\"Countess\\\\" Lovelace"}', 'published', '2026-01-02 03:04:05'), ` +
        `('e2', 's1', 'draft', 'd1', '{"name":7}', 'draft', '2026-01-02 03:04:05'), ` +
        `('e3', 's1', 'party', 'd2', '{}', 'draft', '2026-01-02 03:04:05'), ` +
        // What a name without a Latin letter in it was given, the first time and the second.
        `('E4', 's1', '', 'd1', '{"name":"\u6771\u4eac"}', 'published', '2026-01-02 03:04:05'), ` +
        `('E5', 's1', '-2', 'd1', '{"name":"\u5927\u962a"}', 'published', '2026-01-02 03:04:05'), ` +
        `('E6', 's1', 'top-2', 'd1', '{"name":"Top 2"}', 'published', '2026-01-02 03:04:05')`,
    );
    await migrate(ROOT, { url });
  });
  after(async () => {
    await pool?.end();
    if (before21) rmSync(before21, { recursive: true, force: true });
  });

  test('a type themes could read stays readable, and has no pages until somebody says so', async () => {
    const types = await rows('SELECT `on_storefront`, `has_pages`, `address` FROM `metaobject_definitions`');
    assert.deepEqual(types.map((row) => ({ ...row })), [
      { on_storefront: 1, has_pages: 0, address: null },
      { on_storefront: 1, has_pages: 0, address: null },
    ]);
  });

  test('a published entry has a date, a draft has none, and each is called what it was', async () => {
    const entries = await rows(
      "SELECT `id`, `display_name`, `published_at` IS NOT NULL AS `dated`, `published_at` = `created_at` AS `then` FROM `metaobject_entries` WHERE `id` IN ('e1', 'e2', 'e3') ORDER BY `id`",
    );
    assert.deepEqual(entries.map((row) => ({ ...row })), [
      { id: 'e1', display_name: 'Ada "Countess" Lovelace', dated: 1, then: 1 },
      { id: 'e2', display_name: null, dated: 0, then: null },
      { id: 'e3', display_name: null, dated: 0, then: null },
    ]);
  });

  test('two types may use one handle, and one type may not use it twice', async () => {
    const add = (id, type) =>
      pool.query('INSERT INTO `metaobject_entries` (`id`, `store_id`, `handle`, `definition_id`) VALUES (?, ?, ?, ?)', [id, 's1', 'ada', type]);
    await add('e4', 'd2');
    await assert.rejects(add('e5', 'd1'), { code: 'ER_DUP_ENTRY' });
  });

  test('an entry that had no address gets one of its own, and the others keep theirs', async () => {
    const entries = await rows("SELECT `id`, `handle` FROM `metaobject_entries` WHERE `definition_id` = 'd1' ORDER BY `id`");
    assert.deepEqual(entries.map((row) => ({ ...row })), [
      { id: 'e1', handle: 'ada' }, { id: 'e2', handle: 'draft' },
      { id: 'E4', handle: 'author-e4' }, { id: 'E5', handle: 'author-e5' }, { id: 'E6', handle: 'top-2' },
    ]);
  });
});
