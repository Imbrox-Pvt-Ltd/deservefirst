/**
 * Platform CLI · default-theme.mjs
 * Gives the default theme to stores that have none.
 *
 * A new store opens with a theme. One created before that answers every address
 * with "not available", and nothing on its Themes screen says why.
 *
 *   node tools/platform-cli/src/default-theme.mjs            which stores
 *   node tools/platform-cli/src/default-theme.mjs --write    give it to them
 *   … --store=<handle or id>   one store only      … --url=<database url>
 *
 * Only a store with no theme at all is touched: one with a theme, live or not,
 * has somebody's choice in it. The exception is this command cut off between
 * its two writes, which leaves the default theme there and not live; running
 * again finishes that. It uses the code a new store goes through, so the
 * result is the same. A second run finds nothing to do.
 * Layer: tooling.
 */

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { themeRootOf } from './seed.mjs';

const require = createRequire(import.meta.url);

/** The name a new store's theme is given, in `composition-root.ts`. */
const DEFAULT_NAME = 'Folio';

/** Resolves to one entry per store that needs it, `themeId` set once it has it. */
export async function installDefaultThemes(root, options = {}) {
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first: `pnpm --filter @deservefirst/api run build`.');
  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL (or pass --url).');
  if (!url.startsWith('mysql')) throw new Error('Only MySQL is wired here; the platform runs on it today.');

  const configured = process.env.DF_DEFAULT_THEME ?? 'tools/platform-cli/blog-theme';
  const folder = isAbsolute(configured) ? configured : join(root, configured);
  if (!existsSync(folder)) throw new Error(`The default theme is not at ${folder}. Set DF_DEFAULT_THEME.`);

  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { storefrontContext, withRequestContext } = require(join(dist, 'core/tenant-context/index.js'));
  const { DefaultThemeService } = require(join(dist, 'storefront/application/index.js'));
  const { FilesystemThemeSource, FilesystemThemeVersionStore, SqlThemeRepository, newThemeId } = require(
    join(dist, 'storefront/infrastructure/index.js'),
  );

  const service = new DefaultThemeService(
    { name: DEFAULT_NAME, source: new FilesystemThemeSource(folder) },
    new FilesystemThemeVersionStore(join(themeRootOf(root), '.versions')),
    newThemeId,
  );
  const pool = await createMysqlPool(url);
  // Every store on purpose: an operator's repair, not a request. Each change
  // below runs inside its own store's context.
  const executor = new MysqlExecutor({ pool });

  try {
    if (options.store) {
      const found = await executor.query(
        'SELECT id FROM stores WHERE deleted_at IS NULL AND (id = ? OR handle = ?)',
        [options.store, options.store],
      );
      if (found.length === 0) throw new Error(`No store "${options.store}".`);
    }
    const stores = await executor.query(
      `SELECT s.id, s.handle, s.name, COUNT(t.id) AS themes FROM stores s
         LEFT JOIN themes t ON t.store_id = s.id AND t.deleted_at IS NULL
        WHERE s.deleted_at IS NULL${options.store ? ' AND (s.id = ? OR s.handle = ?)' : ''}
        GROUP BY s.id, s.handle, s.name
       HAVING COUNT(t.id) = 0 OR (COUNT(t.id) = 1 AND MAX(t.name) = ? AND MAX(t.role) <> 'main')
        ORDER BY s.handle`,
      [...(options.store ? [options.store, options.store] : []), DEFAULT_NAME],
    );

    const report = [];
    for (const store of stores) {
      const entry = {
        storeId: String(store.id),
        handle: String(store.handle),
        name: String(store.name),
        unfinished: Number(store.themes) > 0,
      };
      report.push(entry);
      if (!options.write) continue;
      try {
        const given = await withRequestContext(storefrontContext(entry.storeId), () =>
          service.provide(new SqlThemeRepository(executor, mysqlDialect, () => randomUUID())),
        );
        // Null when somebody added a theme since the list was read.
        if (given) entry.themeId = given.themeId;
        else entry.skipped = 'it has a theme now';
      } catch (error) {
        // One store's trouble is not a reason to leave the rest closed.
        entry.problem = error.message;
      }
    }
    return report;
  } finally {
    await pool.end();
  }
}

export function printDefaultThemes(report, write) {
  if (report.length === 0) return console.log('\nEvery store has a theme. Nothing to do.');
  console.log('');
  for (const entry of report) {
    const outcome = entry.problem
      ? `PROBLEM: ${entry.problem}`
      : entry.skipped
        ? `left alone: ${entry.skipped}`
        : entry.themeId
          ? `now opens with ${DEFAULT_NAME} (${entry.themeId})`
          : entry.unfinished
            ? `has ${DEFAULT_NAME}, not live: would be made live`
            : `has no theme: would get ${DEFAULT_NAME}`;
    console.log(`  ${entry.handle} (${entry.name})  ${outcome}`);
  }
  if (!write) console.log('\nNothing was changed. Run again with --write to apply.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const value = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const write = process.argv.includes('--write');
  installDefaultThemes(root, { url: value('url'), store: value('store'), write })
    .then((report) => {
      printDefaultThemes(report, write);
      process.exit(report.some((entry) => entry.problem) ? 1 : 0);
    })
    .catch((error) => {
      console.error(`\ndefault-theme failed: ${error.message}`);
      process.exit(1);
    });
}
