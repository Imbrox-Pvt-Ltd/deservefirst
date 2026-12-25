/**
 * Platform CLI · tests/views-and-folders-migration.test.mjs
 * 0043, 0044 and 0049 leave an older database, a new one and one that `db:sync` made
 * with the same tables, and what the older one held where it was.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { dbSync } from '../src/db-sync.mjs';
import { markApplied, migrate } from '../src/migrate.mjs';

const require = createRequire(import.meta.url);
/** Later migrations have tests of their own. */
const throughThis = ({ applied }) => applied.filter((version) => version <= '0045');
const TABLES = ['files', 'file_folders', 'list_views', 'storefront_privacy', 'storefront_pixels'];

describe('views and folders across the upgrade', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let older;
  const pools = {};
  const urls = {};
  const rows = async (which, sql) => (await pools[which].query(sql))[0];

  /** Columns and indexes, whatever their order. */
  const shape = async (which) => {
    const found = {};
    for (const table of TABLES) {
      found[table] = [
        ...(await rows(which, `SHOW COLUMNS FROM \`${table}\``)).map(({ Field, Type, Null, Default }) => `${Field} ${Type} ${Null} ${Default}`),
        ...(await rows(which, `SHOW INDEX FROM \`${table}\``)).map((row) => `${row.Key_name} ${row.Seq_in_index} ${row.Column_name} ${row.Non_unique}`),
      ].sort();
    }
    return found;
  };

  before(async () => {
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    for (const which of ['old', 'new', 'synced']) {
      urls[which] = await worktreeDatabase(`_vf_${which}`, { empty: true });
      pools[which] = await createMysqlPool(urls[which]);
    }
    // The same checkout with fewer migrations: what a store runs today.
    older = mkdtempSync(join(tmpdir(), 'df-migrations-'));
    cpSync(join(ROOT, 'migrations'), join(older, 'migrations'), { recursive: true });
    for (const name of readdirSync(join(older, 'migrations'))) if (name > '0043') rmSync(join(older, 'migrations', name));
    symlinkSync(join(ROOT, 'apps'), join(older, 'apps'));
    await migrate(older, { url: urls.old });
    await pools.old.query(
      'INSERT INTO `files` (`id`, `store_id`, `handle`, `name`, `storage_key`, `mime_type`, `size_bytes`, `status`) ' +
        "VALUES ('f1', 's1', 'f1', 'a.jpg', 'files/f1-a.jpg', 'image/jpeg', 7, 'ready')",
    );
  });
  after(async () => {
    for (const pool of Object.values(pools)) await pool.end();
    if (older) rmSync(older, { recursive: true, force: true });
  });

  test('an older database, a new one and a synced one end alike', async () => {
    assert.deepEqual(throughThis(await migrate(ROOT, { url: urls.old })), ['0043', '0044', '0045']);
    await migrate(ROOT, { url: urls.new });
    await dbSync(ROOT, { url: urls.synced, seededNext: true });
    const wanted = await shape('new');
    assert.ok(wanted.files.some((line) => line.startsWith('folder_id ')));
    assert.deepEqual(await shape('old'), wanted);
    assert.deepEqual(await shape('synced'), wanted);
  });

  test('a file from before lies at the top, as it was', async () => {
    const [file] = await rows('old', "SELECT `name`, `size_bytes`, `folder_id`, `version` FROM `files` WHERE `id` = 'f1'");
    assert.deepEqual({ ...file }, { name: 'a.jpg', size_bytes: 7, folder_id: null, version: 1 });
  });

  test('where db:sync came first, migrate takes the tables over with what is in them', async () => {
    await pools.synced.query('DROP TABLE IF EXISTS `schema_migrations`');
    await pools.synced.query("INSERT INTO `file_folders` (`id`, `store_id`, `handle`, `name`) VALUES ('d1', 's1', 'h', 'Kept')");
    const before = await shape('synced');
    for (const name of readdirSync(join(older, 'migrations'))) await markApplied(ROOT, name.slice(0, 4), { url: urls.synced });
    assert.deepEqual(throughThis(await migrate(ROOT, { url: urls.synced })), ['0043', '0044', '0045']);
    assert.deepEqual(await shape('synced'), before);
    assert.equal((await rows('synced', 'SELECT `name` FROM `file_folders`'))[0].name, 'Kept');
  });
});
