/**
 * Platform CLI · seed-blog-store.mjs
 * A store with every commerce module off: a blog, some pages and a policy.
 *
 *   set -a; . ./.env; set +a
 *   node tools/platform-cli/src/seed-blog-store.mjs [--theme=<directory>]
 *
 * Beside `platform seed` rather than inside it, and in an organisation of its
 * own, so running either one never removes the other's data. Safe to repeat:
 * it clears the rows it wrote last time and writes them again.
 *
 * It also gives the store a few products and a collection. They are the point:
 * a store with an empty catalogue shows no products whether or not the module
 * is off, so only a store that HAS some can prove they are hidden. Turn the
 * catalogue back on to see them:
 *
 *   pnpm platform module:enable catalog --store=journal
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { manifestsOf } from './manifests.mjs';
import { setModuleState } from './module-state.mjs';
import { installSeedTheme, SEED } from './seed.mjs';

const require = createRequire(import.meta.url);

/**
 * Every module that sells something. What is left is a website.
 *
 * In the order they are turned off: orders needs the catalogue and customers,
 * and nothing may stay on without what it needs. Turning them on is the reverse.
 */
export const COMMERCE_MODULES = [
  'orders',
  'catalog',
  'catalogs',
  'inventory',
  'checkout',
  'payments',
  'delivery',
  'discounts',
  'gift-cards',
  'customers',
];

export const BLOG_STORE = {
  org: 'seed-blog-org',
  entity: 'seed-blog-entity',
  store: 'seed-store-journal',
  handle: 'journal',
  user: 'seed-blog-user',
  role: 'seed-blog-role',
  email: 'editor@journal.test',
  password: 'a-perfectly-fine-passphrase',
};

const DAY = 864e5;

/** Blog handle, title, then posts: handle, title, author, excerpt, body, days ago, status. */
const BLOGS = [
  ['news', 'News', [
    ['welcome', 'Welcome to the journal', 'Ada Moreau', 'What this site is and who writes it.', '<p>This site is a journal. It has articles, pages and nothing for sale.</p>', 12, 'published'],
    ['spring-programme', 'The spring programme', 'Ada Moreau', 'Four talks and an open day.', '<p>Four talks and an open day between March and May.</p>', 5, 'published'],
    ['unfinished', 'An unfinished post', 'Ada Moreau', '', '<p>Still being written.</p>', 0, 'draft'],
  ]],
  ['field-notes', 'Field notes', [
    ['linen-and-light', 'Linen and light', 'Tom Hale', 'Notes from a morning in the mill.', '<p>The mill faces east, so the looms start with the sun.</p>', 2, 'published'],
  ]],
];

const PAGES = [
  ['about', 'About', '<p>We write about making things.</p>'],
  // The template that has the form.
  ['contact', 'Contact', '<p>Write to us. We read everything.</p>', 'contact'],
];

const POLICIES = [
  ['privacy', 'privacy-policy', 'Privacy policy', '<p>We keep your message so that we can answer it.</p>'],
];

const PRODUCTS = [
  ['linen-shirt', 'Linen shirt', '4500'],
  ['field-jacket', 'Field jacket', '12900'],
];

export async function seedBlogStore(root, options = {}) {
  const dist = join(root, 'apps/api/dist');
  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL.');

  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { closeShardDirectory } = require(join(dist, 'core/tenant-context/index.js'));
  const { SqlIdentityRepository } = require(join(dist, 'auth/infrastructure/index.js'));
  const { atTheTerminal } = require(join(dist, 'core/lasting-access/index.js'));
  const { Query } = require(join(dist, 'core/query/index.js'));
  const { hashPassword, SYSTEM_ROLES } = require(join(dist, 'auth/domain/index.js'));
  const { isPlatformPermission } = require(join(root, 'packages/contracts/dist/roles.js'));

  const theme = options.theme ?? SEED.theme;
  if (theme === SEED.theme) installSeedTheme(root);

  const pool = await createMysqlPool(url);
  const executor = new MysqlExecutor({ pool });
  const identity = new SqlIdentityRepository(executor, mysqlDialect);
  const terminal = atTheTerminal(new Query(executor, mysqlDialect, { storeScopedTables: [] }));
  const { org, entity, store, handle, user, role, email, password } = BLOG_STORE;

  const insert = (table, row) =>
    executor.query(
      `INSERT INTO \`${table}\` (${Object.keys(row).map((name) => `\`${name}\``).join(', ')})
       VALUES (${Object.keys(row).map(() => '?').join(', ')})`,
      Object.values(row),
    );

  try {
    for (const table of [
      'themes', 'store_domains', 'store_module_states', 'menus', 'blog_comments', 'blog_posts', 'blogs', 'pages', 'policies',
      'product_variants', 'products', 'collections', 'contact_messages', 'storefront_access',
      // The records come back with the same ids, and would find their old words.
      'menus_translations', 'pages_translations', 'policies_translations', 'blogs_translations', 'blog_posts_translations',
    ]) {
      await executor.query(`DELETE FROM \`${table}\` WHERE \`store_id\` = ?`, [store]);
    }
    for (const table of ['role_assignments', 'roles', 'memberships', 'stores', 'business_entities']) {
      await executor.query(`DELETE FROM \`${table}\` WHERE \`organization_id\` = ?`, [org]);
    }
    await executor.query('DELETE FROM `users` WHERE `id` = ?', [user]);
    await executor.query('DELETE FROM `organizations` WHERE `id` = ?', [org]);

    const now = new Date();
    await identity.createOrganization({ id: org, name: 'Journal', requireSecureSignIn: false, createdAt: now });
    await identity.createBusinessEntity({
      id: entity, organizationId: org, name: 'Journal Press', countryCode: 'FR',
      companyType: 'Association', taxRegistrationId: null, archivedAt: null,
    });
    await identity.createStore({
      id: store, organizationId: org, handle, name: 'Journal', businessEntityId: entity,
      type: 'live', status: 'active', defaultLocale: 'en-US', timeZone: 'UTC',
      baseCurrency: 'EUR', featurePreviews: [], createdAt: now,
    });

    await identity.createUser(
      {
        id: user, email, emailVerifiedAt: now, secondaryEmail: null, firstName: 'Ada',
        lastName: 'Moreau', status: 'active', mfaEnabled: false, providerRef: null,
        locale: 'en-US', timeZone: 'UTC', createdAt: now,
      },
      await hashPassword(password),
    );
    await identity.createMembership(terminal, {
      id: 'seed-blog-membership', userId: user, storeId: store, organizationId: org,
      status: 'active', invitedBy: null, createdAt: now,
    });
    const owner = SYSTEM_ROLES.find((entry) => entry.key === 'owner');
    const declared = manifestsOf(root).flatMap((manifest) =>
      (manifest.permissions ?? []).map((entry) => entry.key),
    );
    await identity.createRole({
      id: role, organizationId: org, storeId: null, category: 'organization',
      name: owner.name, description: '', system: true, grantsApproval: true,
      permissions: [...new Set([...owner.permissions, ...declared, 'store.read'])]
        .filter((key) => !isPlatformPermission(key)),
    });
    await identity.assignRole(terminal, {
      id: 'seed-blog-ra', organizationId: org, userId: user, roleId: role, storeId: null,
    });

    // Open, where a store somebody creates starts private: this one is for looking at.
    await insert('storefront_access', { id: store, store_id: store, state: 'open', version: 1 });
    await insert('themes', {
      id: 'seed-blog-theme', store_id: store, handle: 'seed-blog-theme', name: 'Starter',
      role: 'main', source_kind: 'filesystem', source_ref: theme, theme_version: '1.0.0',
      author: 'DeserveFirst', published_at: now, published_channels: '[]', version: 1,
    });
    // An alias for the reason `seed.mjs` gives: a primary would redirect to https.
    await insert('store_domains', {
      id: 'seed-blog-domain', store_id: store, handle: 'seed-blog-domain',
      host: `${handle}.localhost`, role: 'alias', status: 'verified', reaches_us: 1,
      verified_at: now, last_checked_at: now, verification_token: 'seed-blog-verification',
      published_channels: '[]', version: 1,
    });

    let articles = 0;
    for (const [blogHandle, title, posts] of BLOGS) {
      const blogId = `seed-blog-${blogHandle}`;
      await insert('blogs', { id: blogId, store_id: store, handle: blogHandle, title, version: 1 });
      for (const [postHandle, postTitle, author, excerpt, body, daysAgo, status] of posts) {
        await insert('blog_posts', {
          id: `seed-blog-post-${postHandle}`, store_id: store, blog_id: blogId,
          handle: postHandle, title: postTitle, author, excerpt, body, status,
          published_at: status === 'published' ? new Date(now.getTime() - daysAgo * DAY) : null,
          version: 1,
        });
        articles += 1;
      }
    }
    for (const [pageHandle, title, body, template = null] of PAGES) {
      await insert('pages', {
        id: `seed-blog-page-${pageHandle}`, store_id: store, handle: pageHandle, title, body,
        template_suffix: template, status: 'published', published_at: now, version: 1,
      });
    }
    // The two menus every theme names, as a newly created store gets them.
    for (const [menuHandle, title, items] of [
      ['main-menu', 'Main menu', [
        { id: 'mi-home', title: 'Home', target: 'home', url: '/', subjectId: null },
        { id: 'mi-blog', title: 'Blog', target: 'blog', url: '/blogs/news', subjectId: 'seed-blog-news' },
      ]],
      ['footer', 'Footer menu', [{ id: 'mi-search', title: 'Search', target: 'search', url: '/search', subjectId: null }]],
    ]) {
      await insert('menus', {
        id: `seed-blog-menu-${menuHandle}`, store_id: store, handle: menuHandle, title,
        items: JSON.stringify(items.map((item) => ({ ...item, children: [] }))), version: 1,
      });
    }
    for (const [kind, policyHandle, title, body] of POLICIES) {
      await insert('policies', {
        id: `seed-blog-policy-${kind}`, store_id: store, handle: policyHandle,
        policy_type: kind, title, body, version: 1,
      });
    }

    for (const [productHandle, title, price] of PRODUCTS) {
      const id = `seed-blog-product-${productHandle}`;
      await insert('products', {
        id, store_id: store, handle: productHandle, title, description: `<p>${title}</p>`,
        status: 'active', vendor: 'Journal', price_amount_minor: price, price_currency: 'EUR',
        version: 1,
      });
      await insert('product_variants', {
        id: `${id}-v1`, store_id: store, product_id: id, option_values: '{}',
        price_amount_minor: price, price_currency: 'EUR', inventory_quantity: 5, version: 1,
      });
    }
    await insert('collections', {
      id: 'seed-blog-collection', store_id: store, handle: 'workwear', title: 'Workwear',
      description: '', type: 'manual', match: 'all', conditions: '[]', exclusions: '[]',
      product_ids: JSON.stringify(PRODUCTS.map(([name]) => `seed-blog-product-${name}`)),
      sort_order: 'manual', version: 1,
    });

    for (const moduleId of COMMERCE_MODULES) {
      await setModuleState(root, { moduleId, enabled: false, storeHandle: handle, url });
    }

    return { host: `${handle}.localhost`, blogs: BLOGS.length, articles, pages: PAGES.length, email, password };
  } finally {
    // The shard directory opens a pool of its own; left open it holds the process.
    await closeShardDirectory();
    await pool.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
  const theme = process.argv.find((arg) => arg.startsWith('--theme='))?.slice('--theme='.length);
  seedBlogStore(root, { theme })
    .then((made) => {
      const port = process.env.API_PORT ?? '4000';
      console.log(`Blog-only store: http://${made.host}:${port}/`);
      console.log(`  ${made.blogs} blogs, ${made.articles} articles, ${made.pages} pages; every commerce module off`);
      console.log(`  Admin sign-in: ${made.email} / ${made.password}`);
    })
    .catch((error) => {
      console.error(`seed-blog-store failed: ${error.message}`);
      process.exitCode = 1;
    });
}
