/**
 * Platform CLI · tests/db-sync-release.test.mjs
 * db:sync never takes a module away from stores that already have it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { dbSync } from '../src/db-sync.mjs';

const require = createRequire(import.meta.url);

describe('db:sync on an install that has stores', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let url;
  let pool;
  const columns = async () => (await pool.query('SHOW COLUMNS FROM `platform_module_states`'))[0].map((row) => row.Field);

  before(async () => {
    url = await worktreeDatabase('_sync');
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    pool = await createMysqlPool(url);
    // The schema as it was before release states existed.
    if ((await columns()).includes('release_state')) {
      await pool.query('ALTER TABLE `platform_module_states` DROP COLUMN `release_state`');
    }
    await pool.query('DROP TABLE IF EXISTS `schema_migrations`');
    await pool.query('DELETE FROM `stores`');
    await pool.query("INSERT INTO `stores` (`id`, `organization_id`, `name`, `handle`) VALUES ('s1', 'o1', 'One', 'one')");
  });
  after(() => pool?.end());

  test('it stops before changing anything and names the commands that upgrade it', async () => {
    await assert.rejects(dbSync(ROOT, { url }), (error) => {
      assert.match(error.message, /turn commerce off/);
      assert.match(error.message, /migrate:mark 0001\n\s+platform migrate:mark 0002\n\s+platform migrate\n/);
      return true;
    });
    assert.ok(!(await columns()).includes('release_state'));
  });

  test('a mark already made is not asked for again', async () => {
    await pool.query('CREATE TABLE `schema_migrations` (`version` VARCHAR(32) NOT NULL PRIMARY KEY)');
    await pool.query("INSERT INTO `schema_migrations` VALUES ('0001'), ('0002')");
    await assert.rejects(dbSync(ROOT, { url }), (error) => !/migrate:mark/.test(error.message) && /platform migrate\n/.test(error.message));
  });

  test('with no stores there is nothing to lose, and it goes ahead', async () => {
    await pool.query('DELETE FROM `stores`');
    await dbSync(ROOT, { url });
    assert.ok((await columns()).includes('release_state'));
  });
});
