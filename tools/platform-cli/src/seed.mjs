/**
 * Platform CLI · seed.mjs
 * Deterministic, idempotent development seed (§17.5). Creates one organization,
 * two legal entities, two stores and a handful of products — enough to exercise
 * the admin against real data, including the case that matters most: the same
 * product handle existing in two stores.
 *
 * And a STOREFRONT. For a long time it did not, and the consequence was that
 * every storefront proof on this project rested on one developer's hand-built
 * database: the seed wrote no `themes` row, so nothing could be rendered, and
 * no `store_domains` row, so no hostname resolved to a store. A clean checkout
 * produced an admin full of data in front of a storefront that answered "Store
 * not available" on every host, and nobody could reproduce a single storefront
 * finding from it (**B82-021**).
 * Layer: tooling.
 */

import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, isAbsolute, join } from 'node:path';

import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/**
 * The one definition of "governs the platform, not a tenant".
 *
 * Read from the built contracts rather than restated here. Restating it is how
 * the seed and the runtime end up disagreeing about which permissions a
 * merchant may hold, and that disagreement is exactly the bug this fixes.
 */
const { isPlatformPermission } = require('../../../packages/contracts/dist/roles.js');

export const SEED = {
  org: 'seed-org',
  entityUs: 'seed-entity-us',
  entityIn: 'seed-entity-in',
  storeA: 'seed-store-us',
  storeB: 'seed-store-in',
  user: 'seed-user',
  role: 'seed-role-owner',
  /**
   * The platform operator — a person, not a merchant.
   *
   * Separate because the permissions that govern every store were being granted
   * to the store owner, so a merchant could disable a module platform-wide. An
   * operator is not a bigger merchant; it is a different actor, and the seed has
   * to make that visible or the next person to read it will assume otherwise.
   */
  operator: 'seed-operator',
  operatorRole: 'seed-role-operator',
  /**
   * The theme directory the seeded stores render from.
   *
   * A name, not a path: `SqlStoreResolver` reads `source_ref` as one directory
   * under the theme root and refuses anything that is not a bare, safe name.
   */
  theme: 'starter',
};

/**
 * Handle per store, in one place.
 *
 * The storefront hostname is derived from it, so a handle written twice is a
 * hostname that stops resolving the day somebody changes one of them.
 */
const STORE_HANDLES = {
  [SEED.storeA]: 'acme-us',
  [SEED.storeB]: 'acme-in',
};

/** The theme this repository ships for the seed to install. */
const SEED_THEME_SOURCE = 'tools/platform-cli/seed-theme';

/**
 * Where the running API will look for theme directories.
 *
 * Mirrors `resolveFromInstall(process.env.DF_THEME_ROOT ?? 'theme')` in the
 * composition root. It has to: the seed writes the theme's files and records a
 * row pointing at them, and if the two disagreed about the root the row would
 * name a directory the storefront cannot open — which is the "This theme is
 * incomplete" failure B10-003 already cost this project once.
 */
export function themeRootOf(root) {
  const configured = process.env.DF_THEME_ROOT ?? 'theme';
  return isAbsolute(configured) ? configured : join(root, configured);
}

/**
 * Puts the starter theme where the storefront can read it.
 *
 * The theme root is gitignored — a licensed commercial theme is kept there to
 * validate against and must never be committed — so a fresh worktree has no
 * theme files at all. The seed therefore COPIES the small theme this repository
 * does ship into that directory rather than referencing it where it lives:
 * `source_ref` is one directory name under the theme root by design, so a row
 * pointing into `tools/` is not expressible.
 *
 * Never overwrites. A developer who has edited the installed copy, or dropped a
 * real theme under this name, keeps what they have; re-running the seed is for
 * the data, not for their files.
 */
export function installSeedTheme(root) {
  const source = join(root, SEED_THEME_SOURCE);
  const target = join(themeRootOf(root), SEED.theme);

  if (!existsSync(source)) {
    throw new Error(`The starter theme is missing from this checkout (${SEED_THEME_SOURCE}).`);
  }
  if (existsSync(target)) return { path: target, installed: false };

  mkdirSync(dirname(target), { recursive: true });
  cpSync(source, target, { recursive: true });
  return { path: target, installed: true };
}

const PRODUCTS = [
  ['The Collection Snowboard: Liquid', 'liquid-snowboard', 74995, 'Hydrogen Vendor', 'Snowboard', 'active', 50],
  ['The Collection Snowboard: Oxygen', 'oxygen-snowboard', 108500, 'Hydrogen Vendor', 'Snowboard', 'active', 50],
  ['The Multi-managed Snowboard', 'multi-managed-snowboard', 62950, 'Multi-managed Vendor', 'Snowboard', 'active', 500],
  ['The Videographer Snowboard', 'videographer-snowboard', 88500, 'Hydrogen Vendor', 'Snowboard', 'archived', 0],
  ['The Draft Snowboard', 'draft-snowboard', 24950, 'Snowboard Vendor', 'Snowboard', 'draft', 20],
  ['Selling Plans Ski Wax', 'selling-plans-ski-wax', 999, 'Hydrogen Vendor', 'Accessories', 'active', 10],
  ['Gift Card', 'gift-card', 2500, 'Hydrogen Vendor', 'Gift Cards', 'active', 0],
  ['Short Sleeve Tshirt', 'short-sleeve-tshirt', 10000, 'Hydrogen Vendor', 'Apparel', 'active', 25],
];

/**
 * One product per store that exists in NO other store.
 *
 * Both stores otherwise carry the identical catalogue, which is fine for
 * walking screens and useless for the thing that actually went wrong: when
 * every title exists in both shops, a list rendering the WRONG store's rows
 * looks exactly like one rendering the right store's rows. B17-005 shipped
 * through a green smoke run for that reason. These two titles are what let a
 * check say "this is the other shop's data" instead of counting rows and
 * hoping.
 */
const STORE_ONLY_PRODUCTS = {
  [SEED.storeA]: ['Portland Rain Shell', 'portland-rain-shell', 12900, 'Hydrogen Vendor', 'Apparel', 'active', 12],
  [SEED.storeB]: ['Jaipur Block Print Scarf', 'jaipur-block-print-scarf', 189000, 'Hydrogen Vendor', 'Apparel', 'active', 30],
};

/**
 * Orders across the payment and fulfilment paths, so the queue views are not
 * empty and the list's filters have something to filter.
 *
 * The seed had none at all, which meant the Orders screen — the one a merchant
 * opens most — had never been seen with a row in it, and no facet on it could
 * be proved by counting anything. Deliberately spread across both axes,
 * including the combinations that look wrong and are not: paid-but-unfulfilled
 * is the normal state of a shop that has just taken money, and
 * fulfilled-but-unpaid is an invoice waiting to be settled.
 *
 * [reference, email, paymentStatus, fulfilmentStatus, totalMinor, daysAgo]
 */
const ORDERS = [
  ['1001', 'ada@example.test', 'paid', 'fulfilled', 13999, 9],
  ['1002', 'grace@example.test', 'paid', 'unfulfilled', 4999, 6],
  ['1003', 'grace@example.test', 'paid', 'partial', 24999, 5],
  ['1004', 'alan@example.test', 'pending', 'unfulfilled', 8500, 3],
  ['1005', 'katherine@example.test', 'unpaid', 'unfulfilled', 2500, 2],
  ['1006', 'ada@example.test', 'failed', 'unfulfilled', 10000, 1],
  ['1007', 'ada@example.test', 'paid', 'cancelled', 999, 1],
];

/**
 * Contact messages, so the Messages list is not empty on a fresh install.
 *
 * The seed created none, so a screen a merchant checks daily had never been
 * rendered with a row in it — and no facet on it could be proved by counting
 * anything, exactly as with orders before Batch 19. Spread across the statuses
 * a merchant actually triages by.
 *
 * [email, name, body, status]
 */
const MESSAGES = [
  ['ada@example.test', 'Ada Lovelace', 'Do you ship the snowboards to Ireland?', 'new'],
  ['grace@example.test', 'Grace Hopper', 'My order arrived with one glove missing.', 'new'],
  ['alan@example.test', 'Alan Turing', 'Can I change the delivery address on ORD-1004?', 'read'],
  ['katherine@example.test', 'Katherine Johnson', 'Do you offer trade pricing?', 'replied'],
  ['noreply@spam.test', null, 'CHEAP WATCHES CLICK HERE', 'spam'],
];

const COLLECTIONS = [
  ['Snowboards', 'snowboards', 'automated', 'all', [{ field: 'type', operator: 'equals', value: 'Snowboard' }], []],
  // The captured case that only works because exclusions are a first-class rule
  // set: everything tagged Sale, except anything tagged Clearance.
  ['Sale', 'sale', 'automated', 'any', [{ field: 'tag', operator: 'equals', value: 'Sale' }], [{ field: 'tag', operator: 'equals', value: 'Clearance' }]],
  ['Staff picks', 'staff-picks', 'manual', 'all', [], []],
];

/**
 * Manual members for Staff picks, per store.
 *
 * The collection row was written with `product_ids: []`, so `/collections/staff-picks`
 * answered "Nothing in this collection yet" on a store whose catalogue was
 * otherwise full. A merchant can now PUT the members over HTTP; a clean seed
 * still has to put some there, or the one manual collection a shopper can
 * open is empty until somebody does.
 *
 * The store-only product is first so a list rendering the other shop's picks
 * cannot hide behind a shared snowboard.
 */
const STAFF_PICKS = {
  [SEED.storeA]: ['portland-rain-shell', 'liquid-snowboard', 'oxygen-snowboard'],
  [SEED.storeB]: ['jaipur-block-print-scarf', 'liquid-snowboard', 'oxygen-snowboard'],
};

/**
 * Tags the Sale collection's rules actually read.
 *
 * The seed wrote the Sale row and no `products_tags` at all, so the
 * automated collection matched nothing. Ski wax carries both Sale and
 * Clearance: the exclusion is the reason that collection exists, and a seed
 * that never produces a product the rule must hide has not exercised it.
 */
const PRODUCT_TAGS = [
  ['liquid-snowboard', ['Sale']],
  ['short-sleeve-tshirt', ['Sale']],
  ['selling-plans-ski-wax', ['Sale', 'Clearance']],
];

const CUSTOMERS = [
  ['Ada', 'Lovelace', 'ada@example.test', 'active', 'subscribed', 4, 24999],
  ['Grace', 'Hopper', 'grace@example.test', 'active', 'not-subscribed', 2, 8500],
  ['Alan', 'Turing', 'alan@example.test', 'invited', 'pending', 0, 0],
  ['Katherine', 'Johnson', 'katherine@example.test', 'disabled', 'unknown', 1, 4999],
];

/** [status, contactName, email, lines[[productId, title, qty, listPrice]], quotedPrice|null] */
const REQUESTS = [
  ['submitted', 'Nordic Outfitters', 'buyer@nordic.test', [['p-liquid', 'The Collection Snowboard: Liquid', 12, 74995]], null],
  ['quoted', 'Alpine Rentals', 'buyer@alpine.test', [['p-oxygen', 'The Collection Snowboard: Oxygen', 40, 108500]], 97650],
  ['accepted', 'Summit Sports', 'buyer@summit.test', [['p-multi', 'The Multi-managed Snowboard', 25, 62950]], 56655],
  ['declined', 'Powder Co', 'buyer@powder.test', [['p-wax', 'Selling Plans Ski Wax', 500, 999]], 950],
];

/**
 * Releases every module, so development has the whole product to work on.
 *
 * A module nobody released is off, commerce included. That is the release
 * setup, and `DF_SEED_RELEASE=cms` seeds it: the rows written here are taken
 * away and none are added. Neither one touches a decision an operator made.
 */
async function seedModuleReleases(root, executor) {
  if (process.env.DF_SEED_RELEASE === 'cms') {
    await executor.query("DELETE FROM `platform_module_states` WHERE `id` LIKE 'seed-release-%'", []);
    return 0;
  }

  const waiting = manifestsOf(root).filter((manifest) => manifest.initialRelease !== 'public');
  let released = 0;
  for (const { id } of waiting) {
    const decided = await executor.query(
      'SELECT `id` FROM `platform_module_states` WHERE `handle` = ? ' +
        'AND (`enabled` IS NOT NULL OR `release_state` IS NOT NULL)',
      [id],
    );
    if (decided.length > 0) continue;
    await executor.query(
      `INSERT INTO platform_module_states (id, handle, module_id, enabled, release_state, reason, version)
       VALUES (?,?,?,1,'public','Development seed.',1)
       ON DUPLICATE KEY UPDATE enabled = 1, release_state = 'public', reason = VALUES(reason),
         version = version + 1`,
      [`seed-release-${id}`, id, id],
    );
    released += 1;
  }
  return released;
}

export async function seed(root, options = {}) {
  const dist = join(root, 'apps/api/dist');
  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { withRequestContext, closeShardDirectory } = require(
    join(dist, 'core/tenant-context/index.js'),
  );
  const { SqlIdentityRepository } = require(join(dist, 'auth/infrastructure/index.js'));
  const { atTheTerminal } = require(join(dist, 'core/lasting-access/index.js'));
  const { Query } = require(join(dist, 'core/query/index.js'));
  const { hashPassword, SYSTEM_ROLES } = require(join(dist, 'auth/domain/index.js'));
  const { ProductRepositoryImpl } = require(join(dist, 'modules/catalog/infrastructure/index.js'));

  const url = options.url ?? process.env.DATABASE_URL;
  if (!url) throw new Error('Set DATABASE_URL.');

  const pool = await createMysqlPool(url);
  const executor = new MysqlExecutor({ pool });
  const identity = new SqlIdentityRepository(executor, mysqlDialect);
  const terminal = atTheTerminal(new Query(executor, mysqlDialect, { storeScopedTables: [] }));

  try {
    // Idempotent: clear the seed's own rows, never anyone else's.
    for (const [table, column, value] of [
      ['themes', 'store_id', [SEED.storeA, SEED.storeB]],
      ['store_domains', 'store_id', [SEED.storeA, SEED.storeB]],
      ['menus', 'store_id', [SEED.storeA, SEED.storeB]],
      // Before the products they hang off: deleting the product leaves the
      // variant row behind, and the next seed's unique index on
      // (product, option values) then refuses the combination it just removed.
      ['product_variants', 'store_id', [SEED.storeA, SEED.storeB]],
      // Tags hang off the product. Leaving them behind after the product
      // delete would make the next seed's Sale collection match rows whose
      // owner no longer exists — or, worse, a later product that reused an id.
      ['products_tags', 'store_id', [SEED.storeA, SEED.storeB]],
      ['products', 'store_id', [SEED.storeA, SEED.storeB]],
      ['role_assignments', 'organization_id', [SEED.org]],
      ['roles', 'organization_id', [SEED.org]],
      ['memberships', 'organization_id', [SEED.org]],
      ['storefront_access', 'store_id', [SEED.storeA, SEED.storeB]],
      ['stores', 'organization_id', [SEED.org]],
      ['business_entities', 'organization_id', [SEED.org]],
      ['users', 'id', [SEED.user, SEED.operator]],
      ['organizations', 'id', [SEED.org]],
    ]) {
      await executor.query(
        `DELETE FROM \`${table}\` WHERE \`${column}\` IN (${value.map(() => '?').join(',')})`,
        value,
      );
    }

    const now = new Date();
    await identity.createOrganization({ id: SEED.org, name: 'Acme Group', requireSecureSignIn: false, createdAt: now });

    await identity.createBusinessEntity({
      id: SEED.entityUs, organizationId: SEED.org, name: 'Acme Inc.',
      countryCode: 'US', companyType: 'Corporation', taxRegistrationId: null, archivedAt: null,
    });
    await identity.createBusinessEntity({
      id: SEED.entityIn, organizationId: SEED.org, name: 'Acme India Pvt. Ltd.',
      countryCode: 'IN', companyType: 'Private company', taxRegistrationId: null, archivedAt: null,
    });

    const base = { organizationId: SEED.org, type: 'live', status: 'active', defaultLocale: 'en-US', timeZone: 'UTC', featurePreviews: ['extended-variants'], createdAt: now };
    await identity.createStore({ ...base, id: SEED.storeA, handle: STORE_HANDLES[SEED.storeA], name: 'Acme US', businessEntityId: SEED.entityUs, baseCurrency: 'USD' });
    await identity.createStore({ ...base, id: SEED.storeB, handle: STORE_HANDLES[SEED.storeB], name: 'Acme India', businessEntityId: SEED.entityIn, baseCurrency: 'INR' });

    // Open, where a store somebody creates starts private: these are for looking at.
    for (const id of [SEED.storeA, SEED.storeB]) {
      await executor.query(
        "INSERT INTO `storefront_access` (`id`, `store_id`, `state`, `version`) VALUES (?, ?, 'open', 1)",
        [id, id],
      );
    }

    const modulesReleased = await seedModuleReleases(root, executor);

    /**
     * A storefront, which is two rows and a directory.
     *
     * `SqlStoreResolver` answers nothing without a `themes` row whose role is
     * `main` — not "a page with no sections", nothing: the host resolves to
     * null and every URL on the store returns the platform's branded "Store
     * not available". So without this the storefront is not degraded, it is
     * absent, and that is why this belongs in the seed rather than in a
     * developer's notes.
     */
    const theme = installSeedTheme(root);
    let themes = 0;
    let domains = 0;

    for (const storeId of [SEED.storeA, SEED.storeB]) {
      await executor.query(
        `INSERT INTO themes (id, store_id, handle, name, role, source_kind, source_ref,
           theme_version, author, published_at, published_channels, version)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`,
        [
          `seed-theme-${storeId}`, storeId, `seed-theme-${storeId}`, 'Starter',
          'main', 'filesystem', SEED.theme, '1.0.0', 'DeserveFirst', now, '[]',
        ],
      );
      themes += 1;

      /**
       * A hostname, so the storefront resolves with no environment set at all.
       *
       * `<handle>.localhost` because browsers and resolvers send every
       * `*.localhost` label to the loopback address without anything in
       * `/etc/hosts`, which makes it the one name a clean checkout can actually
       * reach. The platform's own subdomain route works too — that is what
       * `DF_STOREFRONT_HOST=localhost` selects — but it needs a variable set,
       * and a storefront that only answers for somebody who knew to set it is
       * the state this row exists to end.
       *
       * Written directly rather than through `normaliseDomain`, which refuses
       * reserved TLDs: a name nobody can own is a name nobody can prove they
       * own, which is the right rule for a merchant connecting a real domain
       * and the wrong one for a development seed whose whole requirement is to
       * be reachable from this machine.
       *
       * `alias`, not `primary`. A primary domain is a canonicalisation
       * instruction — `canonicalRedirect` 301s every other hostname to
       * `https://<primary>` — so seeding one would redirect the platform
       * subdomain to an https URL nothing serves in development. An alias
       * resolves and redirects nothing, which is what a development hostname
       * should do.
       */
      await executor.query(
        `INSERT INTO store_domains (id, store_id, handle, host, role, status,
           reaches_us, verified_at, last_checked_at, verification_token, published_channels, version)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`,
        [
          `seed-domain-${storeId}`, storeId, `seed-domain-${storeId}`,
          `${STORE_HANDLES[storeId]}.localhost`, 'alias', 'verified',
          1, now, now, `seed-verification-${storeId}`, '[]',
        ],
      );
      domains += 1;

      // The two menus every theme names, as a newly created store gets them.
      for (const [handle, title, item] of [
        ['main-menu', 'Main menu', { id: 'mi-home', title: 'Home', target: 'home', url: '/' }],
        ['footer', 'Footer menu', { id: 'mi-search', title: 'Search', target: 'search', url: '/search' }],
      ]) {
        await executor.query(
          `INSERT INTO menus (id, store_id, handle, title, items, version) VALUES (?,?,?,?,?,1)`,
          [
            `seed-menu-${handle}-${storeId}`, storeId, handle, title,
            JSON.stringify([{ ...item, subjectId: null, children: [] }]),
          ],
        );
      }
    }

    await identity.createUser(
      { id: SEED.user, email: 'dev@acme.test', emailVerifiedAt: now, secondaryEmail: null, firstName: 'Dev', lastName: 'User', status: 'active', mfaEnabled: false, providerRef: null, locale: 'en-US', timeZone: 'UTC', createdAt: now },
      await hashPassword('a-perfectly-fine-passphrase'),
    );

    for (const storeId of [SEED.storeA, SEED.storeB]) {
      await identity.createMembership(terminal, { id: `seed-m-${storeId}`, userId: SEED.user, storeId, organizationId: SEED.org, status: 'active', invitedBy: null, createdAt: now });
    }

    const owner = SYSTEM_ROLES.find((role) => role.key === 'owner');

    // Every permission every loaded module declares, plus the role's own.
    // Listing a few by hand went stale the moment a module was added, and the
    // symptom is a screen that renders empty for the store owner — which reads
    // as a broken feature rather than a missing grant.
    const { manifestsOf } = await import('./manifests.mjs');
    const declared = manifestsOf(root).flatMap((manifest) =>
      (manifest.permissions ?? []).map((entry) => entry.key),
    );
    /**
     * A store owner gets every permission EXCEPT the platform's own.
     *
     * `platform.*` governs every store at once. Granting it here — which this
     * did — meant the seeded merchant could disable a module for the whole
     * platform. The filter is on the prefix rather than a list of known keys,
     * so a new platform permission is excluded the day it is declared.
     */
    const tenantPermissions = declared.filter((key) => !isPlatformPermission(key));
    const permissions = [...new Set([...owner.permissions, ...tenantPermissions, 'store.read'])]
      .filter((key) => !isPlatformPermission(key));

    await identity.createRole({ id: SEED.role, organizationId: SEED.org, storeId: null, category: 'organization', name: owner.name, description: '', permissions, system: true, grantsApproval: true });
    await identity.assignRole(terminal, { id: 'seed-ra', organizationId: SEED.org, userId: SEED.user, roleId: SEED.role, storeId: null });

    /**
     * A STORE role per store, the way `StoreProvisioningService` makes one.
     *
     * The seed used to hand the organization role every module permission and
     * stop there, which is not how a store created through the product works —
     * that gets a store-scoped "Store administrator". The difference is
     * invisible until a module declares a store permission after the seed ran:
     * the organization role holds organization-category permissions, so it
     * never gains it, and the seeded owner is the one merchant on the platform
     * who cannot open the new feature. That is exactly how the media library
     * looked broken on `acme-us` while working everywhere else.
     *
     * Seeding the real shape means the boot-time reconciliation keeps these
     * current from now on, for the same reason it keeps every other store's.
     */
    const storeAdmin = SYSTEM_ROLES.find((role) => role.key === 'store-admin');
    const storePermissions = [...new Set([...storeAdmin.permissions, ...tenantPermissions])]
      .filter((key) => !isPlatformPermission(key) && !key.startsWith('partner.'));

    for (const storeId of [SEED.storeA, SEED.storeB]) {
      await identity.createRole({
        id: `seed-role-store-${storeId}`, organizationId: SEED.org, storeId,
        category: 'store', name: storeAdmin.name, description: '',
        permissions: storePermissions, system: true, grantsApproval: true,
      });
      await identity.assignRole(terminal, {
        id: `seed-ra-store-${storeId}`, organizationId: SEED.org,
        userId: SEED.user, roleId: `seed-role-store-${storeId}`, storeId,
      });
    }

    // The operator: holds the platform permissions and nothing else, so the
    // seed demonstrates the separation rather than merely permitting it.
    await identity.createUser(
      { id: SEED.operator, email: 'operator@deservefirst.test', emailVerifiedAt: now, secondaryEmail: null, firstName: 'Platform', lastName: 'Operator', status: 'active', mfaEnabled: false, providerRef: null, locale: 'en-US', timeZone: 'UTC', createdAt: now },
      await hashPassword('a-perfectly-fine-passphrase'),
    );
    await identity.createRole({
      id: SEED.operatorRole, organizationId: SEED.org, storeId: null, category: 'platform',
      name: 'Platform operator', description: 'Governs every store; belongs to no tenant.',
      permissions: declared.filter((key) => isPlatformPermission(key)),
      system: true, grantsApproval: false,
    });
    await identity.assignRole(terminal, { id: 'seed-ra-operator', organizationId: SEED.org, userId: SEED.operator, roleId: SEED.operatorRole, storeId: null });

    let count = 0;
    for (const [storeId, currency] of [[SEED.storeA, 'USD'], [SEED.storeB, 'INR']]) {
      await withRequestContext(
        { requestId: 'seed', correlationId: 'seed', actorType: 'system', userId: null, organizationId: SEED.org, businessEntityId: null, storeId, partnerId: null, appId: null, accessType: 'platform', roleKeys: [], permissions: [], supportSessionId: null, entitlementsHash: null, locale: 'en-US', timeZone: 'UTC', shardKey: null },
        async () => {
          const products = new ProductRepositoryImpl(executor, mysqlDialect);
          for (const [title, handle, price, vendor, type, status, inventory] of [
            ...PRODUCTS,
            STORE_ONLY_PRODUCTS[storeId],
          ]) {
            const productId = `seed-${storeId}-${handle}`;
            /**
             * One default variant, which is what makes the product BUYABLE.
             *
             * The seed wrote `variants: []` and nothing else, and `insert`
             * does not touch the variant table — so every seeded product had
             * no variant row at all. A storefront can render such a product
             * perfectly: the title, the price and the add-to-cart form all
             * come off the product. Only the POST fails, with "That product is
             * not available", because `addToRequest` reads a VARIANT before it
             * writes a line. A seeded shop that browses and cannot sell is the
             * same class of defect as one that cannot render (**B82-021**).
             *
             * No option values: a product with one unnamed variant is what
             * `has_only_default_variant` describes, and giving it an option
             * nobody chose would make every theme draw a pointless selector.
             */
            const variant = {
              id: `${productId}-v1`,
              sku: handle.toUpperCase(),
              optionValues: {},
              price: { amountMinor: BigInt(price), currency },
              inventoryQuantity: inventory,
            };

            await products.insert({
              id: productId, handle, title,
              description: `<p>${title} — seeded for development.</p>`,
              status, vendor, productType: type,
              price: { amountMinor: BigInt(price), currency },
              compareAtPrice: null,
              costPerItem: { amountMinor: BigInt(Math.round(price * 0.4)), currency },
              variants: [variant], optionNames: [],
              publishedChannels: status === 'active' ? ['online-store'] : [],
              version: 1,
            });
            await products.replaceVariants(productId, [variant]);
            count += 1;
          }

          for (const [handle, tags] of PRODUCT_TAGS) {
            await products.setTags(`seed-${storeId}-${handle}`, tags);
          }
        },
      );
    }

    // Collections and customers, so the generic list screens have real data.
    let collections = 0;
    let customers = 0;
    for (const [storeId, currency] of [[SEED.storeA, 'USD'], [SEED.storeB, 'INR']]) {
      await executor.query('DELETE FROM collections WHERE store_id = ?', [storeId]);
      await executor.query('DELETE FROM customers WHERE store_id = ?', [storeId]);

      for (const [title, handle, type, match, conditions, exclusions] of COLLECTIONS) {
        const productIds = handle === 'staff-picks'
          ? STAFF_PICKS[storeId].map((productHandle) => `seed-${storeId}-${productHandle}`)
          : [];
        await executor.query(
          `INSERT INTO collections (id, store_id, handle, title, description, type, \`match\`, conditions, exclusions, product_ids, sort_order, version)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,1)`,
          [`seed-${storeId}-${handle}`, storeId, handle, title, '', type, match,
           JSON.stringify(conditions), JSON.stringify(exclusions), JSON.stringify(productIds), 'manual'],
        );
        collections += 1;
      }

      for (const [first, last, email, state, consent, orders, spent] of CUSTOMERS) {
        const id = `seed-${storeId}-${email.split('@')[0]}`;
        await executor.query(
          `INSERT INTO customers (id, store_id, handle, first_name, last_name, email, phone, state, email_consent, sms_consent, locale, tax_exempt, orders_count, total_spent_amount_minor, total_spent_currency, default_address, note, version)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
          [id, storeId, id, first, last, email, null, state, consent, 'unknown', 'en-US', 0,
           orders, String(spent), currency, null, null],
        );
        customers += 1;
      }
    }

    // Orders, so the busiest list in the admin is not empty on a fresh install.
    let orders = 0;
    for (const [storeId, currency] of [[SEED.storeA, 'USD'], [SEED.storeB, 'INR']]) {
      await executor.query('DELETE FROM orders WHERE store_id = ?', [storeId]);

      for (const [reference, email, paymentStatus, fulfilmentStatus, total, daysAgo] of ORDERS) {
        const id = `seed-${storeId}-order-${reference}`;
        const placedAt = new Date(Date.now() - daysAgo * 864e5);
        // The parts add up to the total, because a merchant reading the detail
        // screen will check: shipping is flat, tax is zero and says why.
        const shipping = 499;
        const subtotal = total - shipping;

        await executor.query(
          `INSERT INTO orders (id, store_id, handle, reference, customer_id, email, currency,
             shipping_address, shipping_code, shipping_name,
             subtotal_amount_minor, subtotal_currency,
             shipping_total_amount_minor, shipping_total_currency,
             tax_total_amount_minor, tax_total_currency,
             total_amount_minor, total_currency, tax_source,
             payment_status, fulfilment_status, placed_at, published_channels, version)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
          [
            id, storeId, id, `ORD-${reference}`, null, email, currency,
            null, null, null,
            String(subtotal), currency,
            String(shipping), currency,
            '0', currency,
            String(total), currency, 'not-calculated',
            paymentStatus, fulfilmentStatus, placedAt, '[]',
          ],
        );
        orders += 1;
      }
    }

    // Contact messages, so the Messages list has something to triage.
    let messages = 0;
    for (const [storeId] of [[SEED.storeA], [SEED.storeB]]) {
      await executor.query('DELETE FROM contact_messages WHERE store_id = ?', [storeId]);

      for (const [index, [email, name, body, status]] of MESSAGES.entries()) {
        const id = `seed-${storeId}-message-${index + 1}`;
        await executor.query(
          `INSERT INTO contact_messages (id, store_id, handle, email, name, body, status, source_path, version)
           VALUES (?,?,?,?,?,?,?,?,1)`,
          [id, storeId, id, email, name, body, status, '/pages/contact'],
        );
        messages += 1;
      }
    }

    // Requests across the whole status path, so the queue views are not empty.
    let requests = 0;
    for (const [storeId, currency] of [[SEED.storeA, 'USD'], [SEED.storeB, 'INR']]) {
      await executor.query('DELETE FROM request_lines WHERE store_id = ?', [storeId]);
      await executor.query('DELETE FROM requests WHERE store_id = ?', [storeId]);

      let sequence = 1001;
      for (const [status, name, email, lines, quoted] of REQUESTS) {
        const id = `seed-${storeId}-rfq-${sequence}`;
        const lineTotal = lines.reduce((sum, [, , qty, price]) => sum + qty * (quoted ?? price), 0);

        await executor.query(
          `INSERT INTO requests (id, store_id, handle, reference, customer_id, contact_email, contact_name,
             status, currency, line_count, subtotal_amount_minor, subtotal_currency, note, internal_note,
             quote_expires_at, submitted_at, responded_at, version)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
          [
            id, storeId, id, `RFQ-${sequence}`, null, email, name, status, currency,
            lines.length, String(lineTotal), currency, null, null,
            status === 'quoted' ? new Date(Date.now() + 14 * 864e5) : null,
            status === 'draft' ? null : new Date(),
            ['quoted', 'accepted', 'declined'].includes(status) ? new Date() : null,
          ],
        );

        let position = 0;
        for (const [productId, title, quantity, price] of lines) {
          await executor.query(
            `INSERT INTO request_lines (id, store_id, handle, request_id, product_id, variant_id, title, sku,
               quantity, list_price_amount_minor, list_price_currency,
               quoted_price_amount_minor, quoted_price_currency, position, note, version)
             VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
            [
              `${id}-l${position}`, storeId, `${id}-l${position}`, id, productId, null, title, null,
              quantity, String(price), currency,
              quoted === null ? null : String(quoted), quoted === null ? null : currency,
              position, null,
            ],
          );
          position += 1;
        }

        sequence += 1;
        requests += 1;
      }
    }

    return {
      organizations: 1,
      businessEntities: 2,
      stores: 2,
      users: 1,
      products: count,
      collections,
      customers,
      orders,
      messages,
      requests,
      themes,
      domains,
      'modules released': modulesReleased,
      /**
       * Reported, not merely done.
       *
       * Where the theme went and which hostnames now answer are the two things
       * a developer needs in order to open the storefront at all, and they are
       * exactly what nobody could discover before.
       */
      storefront: {
        themePath: theme.path,
        themeInstalled: theme.installed,
        hosts: [SEED.storeA, SEED.storeB].map((storeId) => `${STORE_HANDLES[storeId]}.localhost`),
      },
    };
  } finally {
    // Touching store data provisions the store's shard row, and the directory
    // opens a pool of its own to write it. Left open, that pool keeps the
    // process alive: the seed prints nothing more and never returns.
    await closeShardDirectory();
    await pool.end();
  }
}
