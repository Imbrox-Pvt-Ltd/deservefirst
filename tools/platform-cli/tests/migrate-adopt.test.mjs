/**
 * Platform CLI · tests/migrate-adopt.test.mjs
 * A database an early db:sync got to first can still be upgraded, by the same
 * commands as any other, and gets back every module it had.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { dbSync } from '../src/db-sync.mjs';
import { manifestsOf } from '../src/manifests.mjs';
import { markApplied, migrate, migrateStatus } from '../src/migrate.mjs';
import { alreadyDone } from '../src/adopt-sync.mjs';

const require = createRequire(import.meta.url);

describe('migrate after an early db:sync', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let url;
  let pool;
  const rows = async (sql) => (await pool.query(sql))[0];

  before(async () => {
    url = await worktreeDatabase('_adopt');
    await dbSync(ROOT, { url, seededNext: true });
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    pool = await createMysqlPool(url);
    // What that left: every column and table, no ledger, and nothing decided.
    await pool.query('DROP TABLE IF EXISTS `schema_migrations`');
    // The database may be left from an earlier run.
    for (const table of ['stores', 'platform_module_states', 'blog_posts', 'files']) await pool.query(`DELETE FROM \`${table}\``);
    await pool.query('ALTER TABLE `files` DROP COLUMN `focal_y`');
    await pool.query("INSERT INTO `stores` (`id`, `organization_id`, `name`, `handle`) VALUES ('s1', 'o1', 'One', 'one')");
    await pool.query(
      'INSERT INTO `platform_module_states` (`id`, `handle`, `module_id`, `enabled`, `release_state`, `reason`, `version`) VALUES ' +
        // Off before the upgrade; released again after it; and two undecided.
        "('r1', 'gift-cards', 'gift-cards', 0, NULL, 'Off for a year', 1), " +
        "('r2', 'orders', 'orders', 0, 'selected', NULL, 4), " +
        "('r3', 'platform', 'platform', NULL, NULL, NULL, 0), " +
        "('r4', 'ads', 'ads', NULL, NULL, NULL, 2)",
    );
    await pool.query(
      'INSERT INTO `blog_posts` (`id`, `store_id`, `handle`, `blog_id`, `title`, `status`, `published_at`) ' +
        "VALUES ('p1', 's1', 'old', 'b1', 'Old', 'published', '2026-01-01')",
    );
  });
  after(() => pool?.end());

  test('the two marks and migrate finish it', async () => {
    for (const version of ['0001', '0002']) await markApplied(ROOT, version, { url });
    const { applied } = await migrate(ROOT, { url });
    assert.equal(applied[0], '0003');
    assert.ok((await migrateStatus(ROOT, { url })).every((entry) => entry.state === 'applied'));
    assert.deepEqual((await migrate(ROOT, { url })).applied, [], 'and a second run has nothing to do');
  });

  test('every module is back on, and what somebody decided is as they left it', async () => {
    const states = Object.fromEntries(
      (await rows('SELECT `handle`, `release_state` FROM `platform_module_states`')).map((row) => [row.handle, row.release_state]),
    );
    assert.equal(states['gift-cards'], 'off');
    assert.equal(states.orders, 'selected');
    for (const { id } of manifestsOf(ROOT)) {
      if (['gift-cards', 'orders'].includes(id)) continue;
      // The two with no switch have no row, and are never off.
      assert.equal(states[id], ['platform', 'auth'].includes(id) ? undefined : 'public', id);
    }
  });

  test('the steps that are more than a column were not skipped', async () => {
    const [post] = await rows("SELECT `announced_at` FROM `blog_posts` WHERE `id` = 'p1'");
    assert.ok(post.announced_at, 'an old post is not announced again');
    assert.equal((await rows("SHOW COLUMNS FROM `files` LIKE 'focal_y'")).length, 1);
    assert.equal((await rows("SELECT `state` FROM `storefront_access` WHERE `id` = 's1'"))[0]?.state, 'open', 'a store that was public stays public');
    assert.ok((await rows("SHOW INDEX FROM `menus_translations` WHERE `Key_name` = 'uq_menus_tr'")).length > 0);
    assert.ok((await rows("SHOW INDEX FROM `operator_actions` WHERE `Key_name` = 'idx_operator_actions_subject'")).length > 0);
  });

  test('a migration stopped before it was recorded is finished by the next run', async () => {
    const mine = ['0033', '0034', '0035'];
    await pool.query("DELETE FROM `schema_migrations` WHERE `version` IN ('0033', '0034', '0035')");
    assert.deepEqual((await migrate(ROOT, { url })).applied.filter((version) => mine.includes(version)), mine);
    const columns = (await rows('SHOW COLUMNS FROM `content_imports`')).map(({ Field }) => Field);
    assert.ok(columns.includes('details') && columns.includes('last_row') && !columns.includes('column_map'));
    assert.ok((await rows("SHOW INDEX FROM `url_redirects` WHERE `Key_name` = 'idx_url_redirects_path'")).length > 0);
  });

  test('0040 adopts the column db:sync made, and what it says about each file stays', async () => {
    await pool.query("DELETE FROM `schema_migrations` WHERE `version` = '0040'");
    await pool.query(
      "INSERT INTO `files` (`id`, `store_id`, `handle`, `name`, `storage_key`, `mime_type`, `size_bytes`, `status`, `cleaned`) VALUES " +
        "('f1', 's1', 'f1', 'a.jpg', 'files/f1-a.jpg', 'image/jpeg', 1, 'ready', 1), ('f2', 's1', 'f2', 'b.jpg', 'files/f2-b.jpg', 'image/jpeg', 1, 'ready', NULL)",
    );
    assert.deepEqual((await migrate(ROOT, { url })).applied, ['0040']);
    const files = await rows("SELECT `id`, `cleaned` FROM `files` WHERE `id` IN ('f1', 'f2') ORDER BY `id`");
    assert.deepEqual(files.map(({ id, cleaned }) => [id, cleaned]), [['f1', 1], ['f2', null]]);
  });

  test('a later migration still stops on a column that is already there', async () => {
    assert.equal(await alreadyDone(pool, '0015', 'ALTER TABLE `files` ADD COLUMN `alt` TEXT', { errno: 1060 }), false);
  });
});
