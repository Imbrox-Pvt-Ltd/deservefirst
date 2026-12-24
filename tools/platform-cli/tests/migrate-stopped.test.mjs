/**
 * Platform CLI · tests/migrate-stopped.test.mjs
 * A migration that stops halfway is finished by running `migrate` again.
 *
 * MySQL keeps every table, column and index made before the stop, and nothing
 * records them. So each migration from 0020 on is stopped here after every one
 * of its statements, run again, and has to end as if it had never stopped. A
 * new migration is held to it without being named.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { dropWorktreeDatabase, ROOT, worktreeDatabase } from '../../../apps/api/tests/stack.mjs';
import { migrate, readMigrations } from '../src/migrate.mjs';

const require = createRequire(import.meta.url);
const FIRST = '0020';
const all = readMigrations(ROOT);
const later = all.filter(({ version }) => version >= FIRST);

describe('a migration that stops halfway', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, () => {
  const pools = {};
  const urls = {};
  let folder;
  const place = ({ filename, sql }) => writeFileSync(join(folder, 'migrations', filename), sql);
  const rows = async (which, sql) => (await pools[which].query(sql))[0];

  const shape = async (which) => {
    const [{ name }] = await rows(which, 'SELECT DATABASE() AS name');
    const columns = await rows(which, `SELECT table_name t, column_name c, column_type k, is_nullable n, column_default d FROM information_schema.columns WHERE table_schema = '${name}'`);
    const indexes = await rows(which, `SELECT table_name t, index_name i, non_unique u, GROUP_CONCAT(column_name ORDER BY seq_in_index) c FROM information_schema.statistics WHERE table_schema = '${name}' GROUP BY table_name, index_name, non_unique`);
    return [...columns, ...indexes].map((row) => JSON.stringify(row)).sort();
  };

  before(async () => {
    const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
    folder = mkdtempSync(join(tmpdir(), 'migrate-stopped-'));
    mkdirSync(join(folder, 'migrations'));
    symlinkSync(join(ROOT, 'apps'), join(folder, 'apps'));
    for (const entry of all) if (entry.version < FIRST) place(entry);
    for (const which of ['stopped', 'straight']) {
      urls[which] = await worktreeDatabase(`_${which}`, { empty: true });
      await migrate(folder, { url: urls[which] });
      pools[which] = await createMysqlPool(urls[which]);
      await pools[which].query("INSERT INTO `metaobject_definitions` (`id`, `store_id`, `type`, `name`, `display_name_key`) VALUES ('d1', 's1', 'recipe', 'Recipe', 'name')");
      await pools[which].query("INSERT INTO `metaobject_entries` (`id`, `store_id`, `definition_id`, `handle`, `values`, `status`, `created_at`) VALUES ('e1', 's1', 'd1', 'pie', '{\"name\":\"Pie\"}', 'published', '2026-01-01'), ('e2', 's1', 'd1', '', '{\"name\":\"寿司\"}', 'draft', '2026-01-01')");
    }
    await migrate(ROOT, { url: urls.straight });
  });
  after(async () => {
    for (const pool of Object.values(pools)) await pool.end();
    for (const which of ['stopped', 'straight']) await dropWorktreeDatabase(`_${which}`);
    if (folder) rmSync(folder, { recursive: true });
  });

  for (const entry of later) {
    test(`${entry.version} can be stopped after any statement`, async () => {
      const statements = entry.sql.split(/(?<=;)[ \t]*$/m).filter((part) => part.replace(/^\s*--.*$/gm, '').trim() !== '');
      // The last stop is after everything ran and before that was recorded.
      for (let done = 1; done <= statements.length; done += 1) {
        place({ ...entry, sql: `${statements.slice(0, done).join('\n')}\nSELECT * FROM \`the_power_went_out\`;\n` });
        await assert.rejects(migrate(folder, { url: urls.stopped }), (error) => {
          assert.match(error.message, /the_power_went_out/, `after ${done} of ${statements.length}`);
          return true;
        });
      }
      place(entry);
      assert.deepEqual((await migrate(folder, { url: urls.stopped })).applied, [entry.version]);
    });
  }

  test('and the database is the one a straight run leaves', async () => {
    assert.deepEqual(await shape('stopped'), await shape('straight'));
    const entries = 'SELECT `id`, `handle`, `display_name`, `published_at`, `announced_at` FROM `metaobject_entries` ORDER BY `id`';
    assert.deepEqual(await rows('stopped', entries), await rows('straight', entries));
    const types = 'SELECT `id`, `on_storefront`, `translatable`, `has_pages` FROM `metaobject_definitions`';
    assert.deepEqual(await rows('stopped', types), await rows('straight', types));
  });
});
