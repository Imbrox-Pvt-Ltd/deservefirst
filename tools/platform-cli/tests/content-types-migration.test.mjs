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

const NAMES = {
  arabic: '\u0639\u0631\u0628\u064a', ask: 'Who? \u{1f914}', emoji: '\u{1f600} Party \u{1f389}', japanese: '\u6771\u4eac \u5bff\u53f8',
  long: '\u{1f600}'.repeat(300), plain: 'What now?', rare: '\u{20bb7}\u91ce\u5bb6',
};

describe('content types across the upgrade', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  let before21;
  let before39;
  let dates;
  let again;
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
        `('N4', 's1', '', 'd1', '{"name":"\u6771\u4eac"}', 'published', '2026-01-02 03:04:05'), ` +
        `('N5', 's1', '-2', 'd1', '{"name":"\u5927\u962a"}', 'published', '2026-01-02 03:04:05'), ` +
        `('N6', 's1', 'top-2', 'd1', '{"name":"Top 2"}', 'published', '2026-01-02 03:04:05')`,
    );
    const named = 'INSERT INTO `metaobject_entries` (`id`, `store_id`, `handle`, `definition_id`, `values`, `status`, `updated_at`) VALUES ?';
    await pool.query("INSERT INTO `metaobject_definitions` (`id`, `store_id`, `handle`, `type`, `name`, `fields`, `display_name_key`) VALUES ('d3', 's2', 'author', 'author', 'Author', '[]', 'name')");
    const when = new Date('2026-01-02T03:04:05Z');
    await pool.query(named, [[
      ...Object.entries(NAMES).map(([id, name]) => [id, 's2', id, 'd3', JSON.stringify({ name }), 'published', when]),
      // As another program may have written it: the same letters, escaped.
      ['x1', 's2', 'x1', 'd3', '{"name":"\\ud83d\\ude00 escaped"}', 'draft', when],
    ]]);
    dates = await rows("SELECT `id`, `updated_at` FROM `metaobject_entries` WHERE `store_id` = 's2' ORDER BY `id`");

    // First as far as a database that went through 0023 and stopped there, then the rest.
    before39 = mkdtempSync(join(tmpdir(), 'df-migrations-'));
    cpSync(join(ROOT, 'migrations'), join(before39, 'migrations'), { recursive: true });
    for (const name of readdirSync(join(before39, 'migrations'))) if (name > '0039') rmSync(join(before39, 'migrations', name));
    symlinkSync(join(ROOT, 'apps'), join(before39, 'apps'));
    await migrate(before39, { url });
    // MySQL loses nothing in 0023, so the loss is made here for either of them.
    await pool.query("UPDATE `metaobject_entries` SET `display_name` = '? Party ?' WHERE `id` = 'emoji'");
    await migrate(ROOT, { url });
    again = async () => {
      await pool.query("DELETE FROM `schema_migrations` WHERE `version` = '0039'");
      await migrate(ROOT, { url });
    };
  });
  after(async () => {
    await pool?.end();
    for (const folder of [before21, before39]) if (folder) rmSync(folder, { recursive: true, force: true });
  });

  test('a type themes could read stays readable, and has no pages until somebody says so', async () => {
    const types = await rows("SELECT `on_storefront`, `has_pages`, `address` FROM `metaobject_definitions` WHERE `store_id` = 's1'");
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
      { id: 'N4', handle: 'author-n4' }, { id: 'N5', handle: 'author-n5' }, { id: 'N6', handle: 'top-2' },
    ]);
  });

  test('a name keeps its emoji and every script, a second time too, and nothing else moves', async () => {
    const names = async () =>
      Object.fromEntries((await rows("SELECT `id`, `display_name` FROM `metaobject_entries` WHERE `store_id` = 's2'")).map((row) => [row.id, row.display_name]));
    const right = { ...NAMES, long: '\u{1f600}'.repeat(255), x1: '\u{1f600} escaped' };
    const unmoved = async () => {
      assert.deepEqual(await names(), right);
      assert.deepEqual((await rows('SELECT DISTINCT `version` FROM `metaobject_entries`')).map(({ version }) => version), [1]);
      assert.deepEqual(await rows("SELECT `id`, `updated_at` FROM `metaobject_entries` WHERE `store_id` = 's2' ORDER BY `id`"), dates);
    };
    await unmoved();
    await again();
    await unmoved();
  });
});
