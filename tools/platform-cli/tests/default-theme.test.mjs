/**
 * Platform CLI · tests/default-theme.test.mjs
 * Stores with no theme get one; every other store is left as it is.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { dbSync } from '../src/db-sync.mjs';
import { installDefaultThemes } from '../src/default-theme.mjs';

const require = createRequire(import.meta.url);

describe('the default theme for stores that have none', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let url;
  let pool;
  let folder;
  const configured = process.env.DF_THEME_ROOT;
  const themes = async () =>
    (await pool.query('SELECT `store_id`, `name`, `role`, `source_ref`, `id` FROM `themes` ORDER BY `store_id`'))[0]
      .map((row) => ({ ...row }));
  const run = (options = {}) => installDefaultThemes(ROOT, { url, ...options });

  before(async () => {
    url = await worktreeDatabase('_themes');
    await dbSync(ROOT, { url, seededNext: true });
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    pool = await createMysqlPool(url);
    folder = mkdtempSync(join(tmpdir(), 'df-themes-'));
    process.env.DF_THEME_ROOT = folder;
    for (const table of ['stores', 'themes']) await pool.query(`DELETE FROM \`${table}\``);
    for (const id of ['bare', 'chosen', 'cut-off', 'gone', 'second']) {
      await pool.query(
        "INSERT INTO `stores` (`id`, `organization_id`, `name`, `handle`, `deleted_at`) VALUES (?, 'o1', ?, ?, ?)",
        [`s-${id}`, id, id, id === 'gone' ? new Date() : null],
      );
    }
  });
  after(async () => {
    if (configured === undefined) delete process.env.DF_THEME_ROOT;
    else process.env.DF_THEME_ROOT = configured;
    if (folder) rmSync(folder, { recursive: true, force: true });
    await pool?.end();
  });

  test('it says which stores, and changes nothing until told to', async () => {
    // Somebody's own theme, not published yet, is still their choice.
    await pool.query(
      "INSERT INTO `themes` (`id`, `store_id`, `handle`, `name`, `role`, `source_kind`, `source_ref`) VALUES ('t1', 's-chosen', 't1', 'Mine', 'unpublished', 'filesystem', 'starter')",
    );
    assert.deepEqual((await run()).map((entry) => entry.handle), ['bare', 'cut-off', 'second']);
    assert.equal((await themes()).length, 1);
    await assert.rejects(run({ store: 'nobody' }), /No store "nobody"/);
  });

  test('one store, by its handle', async () => {
    const [entry, ...others] = await run({ store: 'cut-off', write: true });
    assert.equal(others.length, 0);
    const [given] = (await themes()).filter((row) => row.store_id === 's-cut-off');
    assert.deepEqual([given.id, given.name, given.role], [entry.themeId, 'Folio', 'main']);
    assert.ok(existsSync(join(folder, '.versions', given.id, given.source_ref, 'layout/theme.liquid')));
  });

  test('all of them, finishing one that was cut off, and a second run finds nothing', async () => {
    await pool.query("UPDATE `themes` SET `role` = 'unpublished' WHERE `store_id` = 's-cut-off'");
    const report = await run({ write: true });
    assert.deepEqual(report.map((entry) => [entry.handle, entry.unfinished, Boolean(entry.themeId)]), [
      ['bare', false, true], ['cut-off', true, true], ['second', false, true],
    ]);
    assert.deepEqual(
      (await themes()).map((row) => [row.store_id, row.name, row.role]),
      [['s-bare', 'Folio', 'main'], ['s-chosen', 'Mine', 'unpublished'], ['s-cut-off', 'Folio', 'main'], ['s-second', 'Folio', 'main']],
    );
    assert.deepEqual(await run({ write: true }), []);
  });
});
