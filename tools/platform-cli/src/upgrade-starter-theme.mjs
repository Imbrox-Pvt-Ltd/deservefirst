/**
 * Platform CLI · upgrade-starter-theme.mjs
 * Brings installed copies of our two themes, the starter and Folio, up to the
 * ones in this checkout.
 *
 * The starter theme printed titles and search terms unescaped. Correcting its
 * source reaches nobody who already has it: a store serves its own copy.
 *
 *   node tools/platform-cli/bin/platform.mjs theme:upgrade-starter            what would change
 *   node tools/platform-cli/bin/platform.mjs theme:upgrade-starter --write    change it
 *   … --store=<store id>   one store only      … --url=<database url>
 *
 * A store whose blogs accept comments gets a visible comment form with it. Those
 * blogs are named in the report, and none is changed.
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

import { FOLIO_SHIPPED } from './folio-shipped.mjs';
import { themeRootOf } from './seed.mjs';

const require = createRequire(import.meta.url);

/**
 * Every version of each starter file ever shipped (Folio's are in
 * `folio-shipped.mjs`), by git blob id.
 *
 * When a starter file changes, add the id it had: `git hash-object <file>`.
 * The current file needs no entry.
 */
export const SHIPPED = {
  'assets/theme.css': [
    'c2c114ce91b74589daf2a0d9c312113c69824052',
    'f704da26060859342a72718a2cfe5a4d8083c221',
    'a0940119061b22fa3bdfde0a92d389c812334754',
    '5088d4a306f3870c704f5237d3d6dbb7b51ee92c',
    '1d35ad244bf9acbb735a984c689da0ec31087d11',
    '8d97b7ce00297876609f0bb42ee0657567b6f96e',
    'ee35a720810de08db139dfc0f162003e8ef563c6',
  ],
  'config/settings_data.json': [
    '6ff14ca75295b4550592921e83808ef656a378b0',
  ],
  'config/settings_schema.json': [
    '7a706c47a3c2545f03c3a82485b2af5fbd19d769',
    'b11b5b95d5b7aa401c97a73c021f864839d1c83c',
  ],
  'layout/theme.liquid': [
    'e513a0b1e6b8d04db82801dbcbfbc9907422f13b',
    'ec0791ef1850681190f451403a3f54b9c90415cc',
    'd39b6f797c92cba7df63f5792e7ded5b68464044',
    '93d44d8f75fe0a9f52f94d61762398d2c00bf320',
    '3a30fcc8657e95d07254fa187fbe7f193fbda848',
    'a572cf27e2d4acf5bf11525857921dea2bef002c',
    '5bf4dd95f0b58bdca5c59b87a9c43fb8e951edbd',
    '33ca90778ff3c45ed8ad32f9f8ffcc9519349d88',
  ],
  'locales/en.default.json': [
    'dee134e0abc332f84d971fec4064725596a2d365',
    'c7d17e3ec5636980561131c141c42bccc098dbcc',
    'b400bce510d5c25eeaff44cf1840c4372f3969fc',
    '695fd7071179cfca9d964443f3fbb919cea9f938',
    'a5ebb97454ac25d323914628c34580155b3be1c4',
    '213a50ce7407a86cb9b8fd6aa8184751aeb1ca93',
    '68f9d7a04684622b6c8abd64ce816b5b2a8e0362',
    'a5abc9b70d0fd21ba4d408265c1f6292944e86e0',
    '8dfdc23f0691a1bddf7bdb1ce53602c16ae02ab4',
    'f3381ba2d99a36bf5bc542ab400a37e98e62082b',
    '0524ba8c3214dcd3d56804bc05ee8146fcba35da',
    '37d4e82e21435ed1663c7d36e1e19a4bc2fd42ef',
  ],
  'locales/fr.json': [
    '23479bb80e69c332a846b3691f129fdaf3cbeb6e',
    '843532b491f820d11f3fcb0defe485d8a49df76d',
    '674776f5b9733fc18790a363dc6eddbe57a92c29',
    '303c73ffff9aa676db2586a797bb00455326ebe7',
    '6035369cb44743f93da07971bcefb3ab8621c0eb',
    '4d409cff207a5f06eb93195ce351422900ea317d',
    '85c4ee8fc578f4ba9874c794155e9424fd9a768a',
    'eb0adfe52c2b26b13322c77ad428e2776c63d0bc',
    'ed005c64c7e2ef2aa52f6665c71281edf85cbd40',
    '6109740d6ada2b3acb86ce15facafd2ada06f3f1',
    '961e9076c16740931f54b7b79541c735c0064cba',
    '3664d9ea85dd725c516618a4fc5a5d5a751eaf49',
    '4c45178e4f220bf258e59a8a048f3d93532cd9cc',
  ],
  'snippets/comments.liquid': [
    '136bdf327e8a70319e8925cb49ad1bd1b9e09470',
    '04986823393b3b77ce1993584486da99670cc0db',
    '5b4e5c5e8475fd8b904a69dc09cf1f3f3679992c',
    '9fabfc27b0971053cda618f02b123acababfa0cf',
    '76f7bb70c2afb917df2dc77c44cf7c93d32b0673',
  ],
  'snippets/contact-form.liquid': [
    '4b886a74c79ba4362a62272d1f2774db0c92a475',
    'a357f69006f1652df9040e78c229aec8ed377393',
  ],
  'snippets/entry-one.liquid': ['c555c04bca29c1f4337596063e4fb953e8aedda3'],
  'snippets/form-messages.liquid': [
    'cf88edb105f13b42c9580ddf13d74f4754382be8',
    '83b3f5db564ffc118f54940f752cceee23a26f7c',
  ],
  'snippets/pagination.liquid': [
    '336365d29c1e48bbfc057fb4c5af02e677de2254',
    '937f216c1380a0868a2713a26b186a0eeeed5350',
  ],
  'snippets/post-card.liquid': ['e58a83d805bad51052e919e35f55621fc55a39aa'],
  'templates/404.liquid': [
    'e4c174ce947da3084b79d5d6f6d0c26e28e8d439',
    '5eef0b199d6c6f06d8afb10e913cce6edec36161',
  ],
  'templates/article.liquid': [
    '91079a026a785562618149b6d449b992e7561884',
    '6b904720763e4e5a19774a7593c6b7b319bca6ba',
    'd0b671bc95d96d8b0eec6f899121ed0b4222716a',
    '14e328ea7ec7b926a1bff0a9ccc533baed10a2d5',
    '705e721b4d609b56b75d63ca87eb88bd06006ab8',
  ],
  'templates/blog.liquid': [
    '144aa6ce1b95005bf75d69fe8db332c0bf942bbe',
    '7a8707ace69467ae09dcc0599efab9c54b303cc6',
    '88dad5c0121ecc0af36c2f96b2669e4a265d0f61',
    '2ac84ff6bafd49b9fb006ae24ace0f857e698dc3',
  ],
  'templates/cart.liquid': [
    'c814074fcebb859a1a1dee67595bf44020dea26e',
    '48eee0759fd62866c150788c63f3568062c50cd3',
  ],
  'templates/collection.liquid': [
    'd98aa44df3daa6e56d27171722710349a6ee64da',
    '52b6410c515cb49e695fdfc64e42b038e61c6dff',
    '6b923159a35948ed6e228ed1e3da471c6c875e52',
  ],
  'templates/index.liquid': [
    '30c75b4c5d5d400a5c273deaedba13cb05d8cad2',
    '544be4dfa9d76efa43e52ef59cfcf77858d5eb3c',
    '3ab1f5b112efe1a6a155cd5b9b2b8390f0f05495',
    'ce48cdb8ae9894e8b5e077ba7cbb9bc25f400077',
  ],
  'templates/list-collections.liquid': [
    'd95963d79dc228451012481740bd2154f777905f',
    '1fa25870238dec88f12711a2f479a6e92c42266f',
  ],
  'templates/metaobject-list.liquid': ['c7f1ce52f5decf72abf31ae5a8e2bf42063b1524'],
  'templates/metaobject-list/faq.liquid': ['baec222320d19d7ad7a2d8ac7b10a598a626f7fb'],
  'templates/metaobject-list/testimonial.liquid': ['2add2e01193a4aa958c596fb90e5c38e35c4de86'],
  'templates/page.contact.liquid': ['23430669f8fabb80cc281b3ffe1efb1e73a3d3fb'],
  'templates/page.liquid': [
    'dbd27e3716a05c2f20b1fe384c5a7c3e35062ebf',
    '4d8494bc01023a40e06cb7d48527790342aa000e',
    '2b986a3990117cb4e426b309b25a58ffb605dd2f',
  ],
  'templates/password.liquid': [
    'dae76ea992d177fba18f95b3eaa41dc9f7fef2e4',
    '40feee02791fea3ae8f802e2cad4371b57d1bb13',
  ],
  'templates/product.liquid': [
    'f225c6bdb3454450321d62664d662f6955520746',
    'cdf9e3ced4e8cb61e4233c15e41121685908a2da',
  ],
  'templates/search.liquid': [
    '25a6526c14a1cd08881c7ffcb651d52e05634a41',
    '849fb20670a4c9285faf9e5b40a1bc1015e4cb2e',
    'd1315075b74619274d371aa5f22d3733ec1860c8',
  ],
};

/** Written in the header of every starter template, and kept by most edits. */
const MARK = 'Layer: theme (seed fixture).';

/** Our themes: where each is, how a copy is recognised, what it once held. */
const THEMES = [
  { folder: 'seed-theme', mark: MARK, shipped: SHIPPED },
  { folder: 'blog-theme', mark: 'Layer: theme (first-party blog theme).', shipped: FOLIO_SHIPPED },
];

const blobId = (bytes) =>
  createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');

/**
 * What to do with one installed copy, or null when it is some other theme.
 *
 * Both arguments map a path to its bytes. Pure, so the rule that a merchant's
 * file is never overwritten can be tested without a database.
 */
export function planUpgrade(installed, starter, { shipped = SHIPPED, mark = MARK } = {}) {
  const isOurs = [...installed].some(
    ([path, bytes]) =>
      path.endsWith('.liquid') &&
      (shipped[path]?.includes(blobId(bytes)) || bytes.includes(mark)),
  );
  if (!isOurs) return null;

  const plan = { files: new Map(installed), replaced: [], added: [], merged: [], edited: [] };
  for (const [path, current] of starter) {
    const own = installed.get(path);
    if (own === undefined) {
      // A newer template may render a snippet the old copy never had.
      plan.added.push(path);
      plan.files.set(path, current);
    } else if (blobId(own) === blobId(current)) {
      continue;
    } else if (shipped[path]?.includes(blobId(own))) {
      plan.replaced.push(path);
      plan.files.set(path, current);
    } else {
      const merged = path.startsWith('locales/') ? withMissingWords(own, current) : null;
      if (merged === null) {
        plan.edited.push(path);
      } else {
        plan.merged.push(path);
        plan.files.set(path, merged);
      }
    }
  }
  // An old copy had no comments at all, whatever its blogs allow.
  plan.showsComments = !takesComments(installed) && takesComments(plan.files);
  return plan;
}

/**
 * A translation file somebody edited, with only the words it lacks added.
 *
 * The new templates ask for keys the old file never had, and a missing one
 * prints as an error. Null when there is nothing to add or it is not JSON.
 */
function withMissingWords(own, current) {
  let added = false;
  const fill = (mine, theirs) => {
    for (const [key, value] of Object.entries(theirs)) {
      if (mine[key] === undefined) {
        mine[key] = value;
        added = true;
      } else if (isGroup(value) && isGroup(mine[key])) {
        fill(mine[key], value);
      }
    }
    return mine;
  };
  try {
    // A translation file may hold comments, and is saved without them.
    const { readThemeJson } = require(
      join(import.meta.dirname, '../../../apps/api/dist/storefront/domain/index.js'),
    );
    const words = readThemeJson(String(own));
    if (!isGroup(words)) return null;
    const filled = fill(words, readThemeJson(String(current)));
    return added ? Buffer.from(`${JSON.stringify(filled, null, 2)}\n`) : null;
  } catch {
    return null;
  }
}

const isGroup = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);

/** Whether a post on this theme has a comment form. */
function takesComments(files) {
  const article = String(files.get('templates/article.liquid') ?? '');
  const form = /\{%-?\s*form\s+'new_comment'/;
  return (
    form.test(article) ||
    (/render\s+'comments'/.test(article) && form.test(String(files.get('snippets/comments.liquid') ?? '')))
  );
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
  const current = THEMES.map((theme) => ({ ...theme, files: filesUnder(join(root, 'tools/platform-cli', theme.folder)) }));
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

      const installed = filesUnder(folder);
      const plan = current
        .map((theme) => planUpgrade(installed, theme.files, theme))
        .find((found) => found !== null);
      if (!plan) continue;
      const lines = plan.edited
        .filter((path) => path.endsWith('.liquid'))
        .flatMap((path) =>
          lintTemplate(path, String(plan.files.get(path)))
            .filter((found) => found.rule === 'unescaped-text')
            .map((found) => ({ file: path, line: found.line, change: found.suggestion })),
        );
      const { replaced, added, merged, edited } = plan;
      const result = { ...entry, replaced, added, merged, edited, lines, commentBlogs: [] };
      if (plan.showsComments && plan.replaced.length > 0) {
        result.commentBlogs = await executor.query(
          `SELECT title, handle, comment_policy AS policy FROM blogs
            WHERE store_id = ? AND deleted_at IS NULL AND comment_policy IN ('open', 'moderated') ORDER BY title, id`,
          [entry.storeId],
        );
      }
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
  if (report.length === 0) console.log('\nNo installed copies of the starter theme or Folio were found.');
  for (const entry of report) {
    console.log(`\n${entry.name} (${entry.themeId}) in store ${entry.storeId}${entry.live ? ', live' : ''}`);
    if (entry.problem) console.log(`  PROBLEM  ${entry.problem}`);
    if (!entry.replaced) continue;
    const done = entry.versionRef !== undefined;
    for (const path of entry.replaced) console.log(`  ${done ? 'replaced' : 'would replace'}  ${path}`);
    if (entry.replaced.length > 0) {
      for (const path of entry.added) console.log(`  ${done ? 'added' : 'would add'}  ${path}`);
      for (const path of entry.merged) {
        console.log(`  ${done ? 'missing words added' : 'would add missing words'}, yours kept  ${path}`);
      }
      if (entry.commentBlogs.length > 0) {
        console.log(`  COMMENTS  a comment form ${done ? 'now appears' : 'will appear'} on posts of these blogs, which accept comments:`);
        for (const blog of entry.commentBlogs) {
          console.log(`    ${blog.title} (/blogs/${blog.handle}), ${blog.policy === 'open' ? 'published at once' : 'held for approval'}`);
        }
        console.log(`    To keep it off, set the blog's comments to Disabled${done ? '' : ' first'}. This command changes no blog.`);
      }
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
