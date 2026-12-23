/**
 * Platform CLI · upgrade-starter-theme.mjs
 * Brings installed copies of the starter theme up to the one in this checkout.
 *
 * The starter theme printed titles and search terms unescaped. Correcting its
 * source reaches nobody who already has it: a store serves its own copy.
 *
 *   node tools/platform-cli/bin/platform.mjs theme:upgrade-starter            what would change
 *   node tools/platform-cli/bin/platform.mjs theme:upgrade-starter --write    change it
 *   … --store=<store id>   one store only      … --url=<database url>
 *
 * A file is replaced only while it is byte for byte a version this repository
 * once shipped. One somebody edited is left alone and listed, with each line to
 * change. The result is a new theme version, checked by rendering it and then
 * pointed at, so a page is never served from half of one and the last version
 * is still there to return to. A second run finds nothing to do.
 *
 * The page cache is keyed by theme version, so a store's stored pages retire
 * when it moves, in every running process, once a process next looks the store
 * up (seconds).
 * Layer: tooling.
 */

import { createHash, randomUUID } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { themeRootOf } from './seed.mjs';

const require = createRequire(import.meta.url);

/**
 * Every version of each starter file ever shipped, by git blob id.
 *
 * When a starter file changes, add the id it had: `git hash-object <file>`.
 * The current file needs no entry.
 */
export const SHIPPED = {
  'layout/theme.liquid': [
    'e513a0b1e6b8d04db82801dbcbfbc9907422f13b',
    'ec0791ef1850681190f451403a3f54b9c90415cc',
    'd39b6f797c92cba7df63f5792e7ded5b68464044',
  ],
  'locales/en.default.json': ['dee134e0abc332f84d971fec4064725596a2d365', 'c7d17e3ec5636980561131c141c42bccc098dbcc'],
  'locales/fr.json': ['674776f5b9733fc18790a363dc6eddbe57a92c29'],
  'snippets/comments.liquid': ['136bdf327e8a70319e8925cb49ad1bd1b9e09470'],
  'templates/404.liquid': ['e4c174ce947da3084b79d5d6f6d0c26e28e8d439'],
  'templates/article.liquid': [
    '91079a026a785562618149b6d449b992e7561884',
    '6b904720763e4e5a19774a7593c6b7b319bca6ba',
    'd0b671bc95d96d8b0eec6f899121ed0b4222716a',
  ],
  'templates/blog.liquid': ['144aa6ce1b95005bf75d69fe8db332c0bf942bbe', '7a8707ace69467ae09dcc0599efab9c54b303cc6'],
  'templates/cart.liquid': ['c814074fcebb859a1a1dee67595bf44020dea26e'],
  'templates/collection.liquid': ['d98aa44df3daa6e56d27171722710349a6ee64da'],
  'templates/index.liquid': ['30c75b4c5d5d400a5c273deaedba13cb05d8cad2', '544be4dfa9d76efa43e52ef59cfcf77858d5eb3c'],
  'templates/list-collections.liquid': ['d95963d79dc228451012481740bd2154f777905f'],
  'templates/page.liquid': ['dbd27e3716a05c2f20b1fe384c5a7c3e35062ebf', '4d8494bc01023a40e06cb7d48527790342aa000e'],
  'templates/password.liquid': ['dae76ea992d177fba18f95b3eaa41dc9f7fef2e4', '40feee02791fea3ae8f802e2cad4371b57d1bb13'],
  'templates/product.liquid': ['f225c6bdb3454450321d62664d662f6955520746'],
  'templates/search.liquid': ['25a6526c14a1cd08881c7ffcb651d52e05634a41', '849fb20670a4c9285faf9e5b40a1bc1015e4cb2e'],
};

/** Written in the header of every starter template, and kept by most edits. */
const MARK = 'Layer: theme (seed fixture).';

const blobId = (bytes) =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/**
 * What to do with one installed copy, or null when it is some other theme.
 *
 * Both arguments map a path to its bytes. Pure, so the rule that a merchant's
 * file is never overwritten can be tested without a database.
 */
export function planUpgrade(installed, starter) {
  const isStarter = [...installed].some(
    ([path, bytes]) =>
      path.endsWith('.liquid') &&
      (SHIPPED[path]?.includes(blobId(bytes)) || bytes.includes(MARK)),
  );
  if (!isStarter) return null;

  const plan = { files: new Map(installed), replaced: [], added: [], edited: [] };
  for (const [path, current] of starter) {
    const own = installed.get(path);
    if (own === undefined) {
      // A newer template may render a snippet the old copy never had.
      plan.added.push(path);
      plan.files.set(path, current);
    } else if (blobId(own) === blobId(current)) {
      continue;
    } else if (SHIPPED[path]?.includes(blobId(own))) {
      plan.replaced.push(path);
      plan.files.set(path, current);
    } else {
      plan.edited.push(path);
    }
  }
  return plan;
}

function filesUnder(root) {
  const found = new Map();
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      const path = join(dir, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile()) found.set(relative(root, path), readFileSync(path));
    }
  };
  walk(root);
  return found;
}

export async function upgradeStarterTheme(root, options = {}) {
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first: `pnpm --filter @deservefirst/api run build`.');
  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL (or pass --url).');
  if (!url.startsWith('mysql')) throw new Error('Only MySQL is wired here; the platform runs on it today.');

  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { storefrontContext, withRequestContext } = require(join(dist, 'core/tenant-context/index.js'));
  const { InMemoryDraftStore, PublishService } = require(join(dist, 'storefront/application/index.js'));
  const { lintTemplate, versionRefFor } = require(join(dist, 'storefront/domain/index.js'));
  const { FilesystemThemeVersionStore, InMemoryThemeSource, SqlThemeRepository } = require(
    join(dist, 'storefront/infrastructure/index.js'),
  );

  const themeRoot = themeRootOf(root);
  const versions = new FilesystemThemeVersionStore(join(themeRoot, '.versions'));
  const starter = filesUnder(join(root, 'tools/platform-cli/seed-theme'));
  const pool = await createMysqlPool(url);
  // Every store on purpose: an operator's repair, not a request. Each change
  // below runs inside its own store's context.
  const executor = new MysqlExecutor({ pool });
  const report = [];

  try {
    const rows = await executor.query(
      `SELECT id, store_id, name, role, source_ref FROM themes
        WHERE deleted_at IS NULL AND source_kind = 'filesystem'${options.store ? ' AND store_id = ?' : ''}
        ORDER BY store_id, id`,
      options.store ? [options.store] : [],
    );

    for (const row of rows) {
      const themeId = String(row.id);
      const ref = String(row.source_ref);
      const folder = /^v_[0-9a-f]{16}$/.test(ref)
        ? join(themeRoot, '.versions', themeId, ref)
        : join(themeRoot, ref);
      const entry = { storeId: String(row.store_id), themeId, name: String(row.name), live: row.role === 'main' };
      if (!existsSync(folder)) {
        report.push({ ...entry, problem: `its files are missing (${relative(root, folder)})` });
        continue;
      }

      const plan = planUpgrade(filesUnder(folder), starter);
      if (!plan) continue;
      const lines = plan.edited
        .filter((path) => path.endsWith('.liquid'))
        .flatMap((path) =>
          lintTemplate(path, String(plan.files.get(path)))
            .filter((found) => found.rule === 'unescaped-text')
            .map((found) => ({ file: path, line: found.line, change: found.suggestion })),
        );
      const result = { ...entry, replaced: plan.replaced, added: plan.added, edited: plan.edited, lines };
      report.push(result);
      if (plan.replaced.length === 0 || !options.write) continue;

      const files = [...plan.files].map(([path, contents]) => ({ path, contents }));
      const versionRef = versionRefFor(files);
      await withRequestContext(storefrontContext(entry.storeId), async () => {
        const themes = new SqlThemeRepository(executor, mysqlDialect, () => randomUUID());
        const text = Object.fromEntries(
          files.filter((file) => /\.(liquid|json|css|js|svg)$/.test(file.path)).map((file) => [file.path, String(file.contents)]),
        );
        const check = await new PublishService(themes, versions, new InMemoryDraftStore(), async () => undefined).preflight(
          { themeId, source: new InMemoryThemeSource(text) },
          Object.entries(text)
            .filter(([path]) => path.startsWith('templates/'))
            .map(([path, contents]) => ({ path, contents })),
        );
        if (!check.ok) {
          result.problem = `not changed: ${check.failures.map((failure) => `${failure.template}: ${failure.reason}`).join('; ')}`;
          return;
        }
        await versions.write(themeId, versionRef, files);
        // Somebody may have saved or published while this was rendering.
        const now = await themes.byId(themeId);
        if (!now || now.versionRef !== ref || (now.role === 'main') !== entry.live) {
          result.problem = 'not changed: the theme was saved meanwhile. Run this again.';
          return;
        }
        if (entry.live) await themes.applyRoleChange({ promote: { themeId, versionRef }, demote: null });
        else await themes.pointTo(themeId, versionRef);
        result.versionRef = versionRef;
      });
    }
  } finally {
    await pool.end?.();
  }
  return report;
}

export function printUpgradeReport(report, write) {
  if (report.length === 0) console.log('\nNo installed copies of the starter theme were found.');
  for (const entry of report) {
    console.log(`\n${entry.name} (${entry.themeId}) in store ${entry.storeId}${entry.live ? ', live' : ''}`);
    if (entry.problem) console.log(`  PROBLEM  ${entry.problem}`);
    if (!entry.replaced) continue;
    const done = entry.versionRef !== undefined;
    for (const path of entry.replaced) console.log(`  ${done ? 'replaced' : 'would replace'}  ${path}`);
    if (entry.replaced.length > 0) {
      for (const path of entry.added) console.log(`  ${done ? 'added' : 'would add'}  ${path}`);
    }
    if (done) console.log(`  now serving ${entry.versionRef}`);
    for (const path of entry.edited) {
      console.log(`  EDITED, left alone  ${path}`);
      for (const line of entry.lines.filter((found) => found.file === path)) {
        console.log(`    line ${line.line}: ${line.change}`);
      }
    }
    if (entry.replaced.length === 0 && entry.edited.length === 0) console.log('  up to date');
  }
  if (!write) console.log('\nNothing was changed. Run again with --write to apply.');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const value = (name) => process.argv.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
  const write = process.argv.includes('--write');
  upgradeStarterTheme(root, { url: value('url'), store: value('store'), write })
    .then((report) => {
      printUpgradeReport(report, write);
      // Said outright: after a write the driver can keep a socket open past
      // `end()`, and the command would then never return. Every write is done.
      process.exit(report.some((entry) => entry.problem) ? 1 : 0);
    })
    .catch((error) => {
      console.error(`\nupgrade-starter-theme failed: ${error.message}`);
      process.exit(1);
    });
}
