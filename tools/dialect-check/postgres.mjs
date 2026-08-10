/**
 * Tools · dialect-check/postgres.mjs
 * Runs adapter-produced statements against a REAL Postgres server.
 *
 * **Why this exists.** ADR 0002 targets Postgres; the platform runs MySQL. For
 * eight batches the dialect claim has been compile-level — "the adapter renders
 * for both engines" — and never executed. Three bugs came out of that gap in
 * two batches, all the same shape and all invisible to a green suite:
 *
 *   · **B33-001** `writeLogs` wrote a literal `?` where `$1` belongs.
 *   · **B33-004** a Postgres arm used `query`, which cannot report a row count.
 *   · **B34-001** an upsert ended in `ON DUPLICATE KEY UPDATE`.
 *
 * The first and third are SYNTAX errors on Postgres. Nothing could have caught
 * them except running them there, which is what this does.
 *
 * **How.** The repositories are asked for their statements with the Postgres
 * dialect — through a runner that records instead of executing — and each one
 * is then `PREPARE`d and `EXECUTE`d on a real server. `PREPARE` is what makes
 * this meaningful: it forces Postgres to parse and plan the statement with its
 * `$n` placeholders, which is precisely what a literal `?` fails.
 *
 * **What it is not.** Not a claim that the platform runs on Postgres. The
 * schema here is minimal and loosely typed, and nothing about migrations,
 * transactions or the driver is covered. It answers exactly one question — does
 * the SQL this adapter emits parse and run on Postgres — and that is the
 * question the three bugs above were on the wrong side of.
 *
 * Skips with a message, and exit code 0, when no server is reachable: a
 * developer without Postgres should not be blocked, and CI that wants this
 * enforced sets `DIALECT_CHECK_REQUIRED=1`.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const DIST = join(ROOT, 'apps', 'api', 'dist');
const DATABASE = process.env.DIALECT_CHECK_DB ?? 'deservefirst_dialect_check';

const green = (text) => `[32m${text}[0m`;
const red = (text) => `[31m${text}[0m`;
const dim = (text) => `[2m${text}[0m`;

function psql(sql) {
  return execFileSync('psql', ['-d', DATABASE, '-v', 'ON_ERROR_STOP=1', '-qtAc', sql], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function serverReachable() {
  try {
    psql('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/** A Postgres literal for a bound value — test data only, never user input. */
function literal(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return `'${value.toISOString()}'::timestamptz`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Prepares and executes one statement, then throws the effect away.
 *
 * `PREPARE` is the point: it makes Postgres parse and plan the text with its
 * placeholders, so a MySQL spelling fails here rather than passing a string
 * comparison somewhere.
 *
 * `ROLLBACK` is the other half, and it is not tidiness. Without it the first
 * run leaves rows behind and the second fails on a primary key — a check that
 * only passes once is a check nobody will run twice, and it reports a dialect
 * failure for something that is not one. Every statement now starts from the
 * same state and leaves it unchanged.
 */
/**
 * Refuses a statement whose `$n` do not run left to right.
 *
 * Throws rather than returning a verdict, so it lands in the same failure
 * report as a syntax error — an out-of-order binding IS the same class of
 * defect, and separating them would suggest one is advisory.
 */
function assertPlaceholdersAscend(sql, parameters, label) {
  const order = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
  const ascending = [...order].sort((a, b) => a - b);

  if (order.some((value, at) => value !== ascending[at])) {
    throw new Error(
      `${label}: placeholders are written ${order.join(', ')} — a value is bound at a ` +
        'different moment than its slot is written, so it fills the wrong one (B37-001)',
    );
  }

  const highest = order.length === 0 ? 0 : Math.max(...order);
  if (highest !== parameters.length) {
    throw new Error(
      `${label}: highest placeholder is $${highest} but ${parameters.length} values were bound`,
    );
  }
}

function runStatement(sql, parameters, index) {
  const name = `dialect_check_${index}`;
  const args = parameters.map(literal).join(', ');
  const execute = parameters.length > 0 ? `EXECUTE ${name}(${args})` : `EXECUTE ${name}`;
  psql(`BEGIN; PREPARE ${name} AS ${sql}; ${execute}; ROLLBACK;`);
}

/** Records what a repository would run, without running it. */
function recorder() {
  const calls = [];
  return {
    calls,
    async query(sql, parameters) {
      calls.push({ sql, parameters });
      return [];
    },
    async execute(sql, parameters) {
      calls.push({ sql, parameters });
      return { affectedRows: 1 };
    },
  };
}

async function main() {
  if (!serverReachable()) {
    const required = process.env.DIALECT_CHECK_REQUIRED === '1';
    const message = `no Postgres server on "${DATABASE}" — dialect check skipped`;
    console.log(required ? red(message) : dim(message));
    if (!required) {
      console.log(dim('  set DIALECT_CHECK_REQUIRED=1 to make this a failure instead'));
    }
    process.exit(required ? 1 : 0);
  }

  /**
   * Apply the schema, EVERY run.
   *
   * **B36-006.** This used to be guarded by `if (tables === 0)`, so the file was
   * applied once and never again — and a table added to `schema.sql` afterwards
   * simply never appeared. Batch 36 added `checkouts`, ran the checker, and got
   * `relation "checkouts" does not exist` against a schema file that plainly
   * declares it. The comment here even said the file "drops and recreates the
   * schema", which was true of the FILE and false of the code beside it: the
   * guard meant it did so exactly once in the database's lifetime.
   *
   * `schema.sql` opens with `DROP SCHEMA public CASCADE`, so applying it every
   * run is idempotent by construction, and the database exists for nothing else
   * — its name says so, and `DIALECT_CHECK_DB` is the only way to point this at
   * anything different.
   */
  execFileSync('psql', ['-d', DATABASE, '-q', '-v', 'ON_ERROR_STOP=1', '-f', join(HERE, 'schema.sql')], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  console.log(dim(`  applied the check schema to "${DATABASE}"`));

  /**
   * Start from empty, whatever a previous run or a previous VERSION of this
   * checker left behind. Each statement rolls back now, but a checker that
   * depended on that having always been true would be a checker whose result
   * varied with its own history — which is what it is here to rule out.
   */
  psql(
    "DO $$DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables " +
      "WHERE schemaname='public' LOOP EXECUTE format('TRUNCATE TABLE %I', t); END LOOP; END$$;",
  );

  const { postgresDialect } = await import(`${DIST}/core/list-engine/dialect.js`);
  const { withRequestContext, storefrontContext } = await import(
    `${DIST}/core/tenant-context/index.js`
  );

  const cases = [];

  /** Registers every statement one repository call produces. */
  const collect = async (label, build, act) => {
    const runner = recorder();
    await act(build(runner));
    for (const [at, call] of runner.calls.entries()) {
      cases.push({
        label: runner.calls.length > 1 ? `${label} [${at + 1}]` : label,
        ...call,
      });
    }
  };

  const { SqlAppRepository } = await import(`${DIST}/apps/infrastructure/app.repository.js`);
  const { SqlSeoRepository } = await import(
    `${DIST}/modules/content/infrastructure/sql-seo.repository.js`
  );
  const { SqlDeploymentRepository } = await import(
    `${DIST}/functions/infrastructure/deployment.repository.js`
  );
  const { ProductRepositoryImpl } = await import(
    `${DIST}/modules/catalog/infrastructure/product.repository.js`
  );
  const { SqlOrderRepository } = await import(
    `${DIST}/modules/orders/infrastructure/sql-order.repository.js`
  );
  const { SqlOfflineRateRepository } = await import(
    `${DIST}/modules/delivery/infrastructure/sql-offline-rate.repository.js`
  );
  const { SqlCatalogRepository } = await import(
    `${DIST}/modules/catalogs/infrastructure/sql-catalog.repository.js`
  );
  const { SqlFileRepository } = await import(
    `${DIST}/modules/files/infrastructure/sql-file.repository.js`
  );

  const app = (runner) => new SqlAppRepository(runner, postgresDialect);

  // B33-001: the batched log insert, which emitted a literal `?`.
  await collect('apps.writeLogs (B33-001)', app, (repo) =>
    repo.writeLogs([
      {
        id: 'log-1', appId: 'a1', storeId: 's1', type: 'api', method: 'GET', path: '/x',
        status: 200, durationMs: 5, apiVersion: '2026-01', deprecation: null, at: new Date(),
      },
      {
        id: 'log-2', appId: 'a1', storeId: 's1', type: 'api', method: 'GET', path: '/y',
        status: 200, durationMs: 6, apiVersion: '2026-01', deprecation: null, at: new Date(),
      },
    ]),
  );

  await collect('apps.allApps (correlated subquery)', app, (repo) => repo.allApps());
  await collect('apps.installationsForStore (join)', app, (repo) =>
    repo.installationsForStore('s1'),
  );
  await collect('apps.updateApp (optimistic lock)', app, (repo) =>
    repo.updateApp({
      id: 'a1', name: 'N', status: 'active', distribution: 'public', appUrl: null,
      redirectUris: [], requestedScopes: [], webhookUrl: null, suspendedReason: null, version: 1,
    }),
  );

  // B34-001: the upsert, which ended in `ON DUPLICATE KEY UPDATE`.
  await collect(
    'content.seo.put (B34-001 upsert)',
    (runner) => new SqlSeoRepository(runner, 'pages_seo', postgresDialect),
    (repo) =>
      withRequestContext(storefrontContext('s1'), () =>
        repo.put('owner-1', {
          title: 'T', description: 'D', canonicalUrl: null, ogImageUrl: null,
          noIndex: false, noFollow: false,
        }),
      ),
  );

  // B33-004: the write whose Postgres arm could not report a row count.
  await collect(
    'functions.save (B33-004)',
    (runner) => new SqlDeploymentRepository(runner, postgresDialect),
    (repo) => repo.save({ id: 'f1', status: 'disabled', disabledReason: 'because' }),
  );
  await collect(
    'functions.forPoint',
    (runner) => new SqlDeploymentRepository(runner, postgresDialect),
    (repo) => repo.forPoint('orders.quote.validate'),
  );

  await collect(
    'catalog.replaceVariants (multi-row insert)',
    (runner) => new ProductRepositoryImpl(runner, postgresDialect),
    (repo) =>
      withRequestContext(storefrontContext('s1'), () =>
        repo.replaceVariants('p1', [
          {
            id: 'v1', sku: 'A', optionValues: { Size: 'S' },
            price: { amountMinor: 100n, currency: 'USD' }, inventoryQuantity: 1,
          },
          {
            id: 'v2', sku: 'B', optionValues: { Size: 'M' },
            price: { amountMinor: 200n, currency: 'USD' }, inventoryQuantity: 2,
          },
        ]),
      ),
  );

  await collect(
    'orders.linesOf',
    (runner) => new SqlOrderRepository(runner, postgresDialect),
    (repo) => withRequestContext(storefrontContext('s1'), () => repo.linesOf('ord-1')),
  );

  await collect(
    'delivery.rates.list',
    (runner) => new SqlOfflineRateRepository(runner, 's1', postgresDialect),
    (repo) => repo.list(),
  );

  await collect(
    'catalogs.list (forOrganization)',
    (runner) => new SqlCatalogRepository(runner, 'org-1', postgresDialect),
    (repo) => repo.list({ status: 'published' }),
  );

  await collect(
    'files.list (LIKE + search + sort)',
    (runner) => new SqlFileRepository(runner, 's1', postgresDialect),
    (repo) => repo.list({ kind: 'document', search: 'logo', sort: 'largest' }),
  );

  // --- Batch 35: the core island ------------------------------------------

  const { SqlWebhookSubscriptionRepository, SqlWebhookDeliveryRepository } = await import(
    `${DIST}/core/webhooks/webhook.repository.js`
  );
  const { SettingsService } = await import(`${DIST}/core/platform-state/settings.service.js`);
  const { countRows } = await import(`${DIST}/core/dashboard/index.js`);
  const { createToolkitPorts } = await import(`${DIST}/core/entity-toolkit/toolkit-ports.js`);
  const { col, compare } = await import(`${DIST}/core/query/index.js`);

  const subs = (runner) => new SqlWebhookSubscriptionRepository(runner, postgresDialect);
  const dels = (runner) => new SqlWebhookDeliveryRepository(runner, postgresDialect);

  await collect('webhooks.insert', subs, (repo) =>
    withRequestContext(storefrontContext('s1'), () =>
      repo.insert({
        id: 'w1', appId: 'a1', eventType: 'orders/create', url: 'https://x.test',
        secret: 's', status: 'active', consecutiveFailures: 0, disabledReason: null, version: 1,
      }),
    ),
  );
  await collect('webhooks.listForStore', subs, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.listForStore()),
  );

  /**
   * The timer's statements, which are the reason to bother.
   *
   * A request never runs these — they are what the delivery job does with no
   * store in context — so they are also what a manual walk-through never
   * reaches, and they are exactly where `scope: 'none'` lives.
   */
  await collect('webhooks.subscriptionsForAppAcrossStores (timer)', subs, (repo) =>
    repo.subscriptionsForAppAcrossStores('a1', ['s1', 's2']),
  );
  await collect('webhooks.save (timer, no context)', subs, (repo) =>
    repo.save({
      id: 'w1', appId: 'a1', eventType: 'orders/create', url: 'https://x.test',
      secret: 's', status: 'disabled', consecutiveFailures: 5, disabledReason: 'too many',
      version: 2,
    }),
  );
  await collect('webhooks.deliveries.create (forStore)', dels, (repo) =>
    repo.create('s1', {
      id: 'd1', subscriptionId: 'w1', eventId: 'e1', eventType: 'orders/create',
      payload: '{}', status: 'pending', attempts: 0, responseStatus: null, error: null,
      nextAttemptAt: new Date(), deliveredAt: null,
    }),
  );
  await collect('webhooks.deliveries.due (timer)', dels, (repo) => repo.due(new Date(), 10));

  await collect(
    'settings.write (delete + insert, store-scoped)',
    (runner) =>
      new SettingsService({
        executor: runner,
        dialect: postgresDialect,
        // The service refuses an undeclared key, so the check declares one.
        defaults: () => new Map([['checkout.taxMode', 'automatic']]),
      }),
    (service) =>
      withRequestContext(storefrontContext('s1'), () =>
        service.setForStore('s1', 'checkout.taxMode', 'manual'),
      ),
  );

  await collect(
    'dashboard.countRows (B35-002 condition)',
    (runner) =>
      countRows(runner, postgresDialect, 'products', {
        where: { status: 'active' },
        predicate: compare(col('price_amount_minor'), '>', 0),
      }),
    (count) => withRequestContext(storefrontContext('s1'), () => count()),
  );

  await collect(
    'toolkit.recordTimeline',
    (runner) =>
      createToolkitPorts({
        executor: runner,
        events: { emit: async () => {} },
        ownerEntity: 'Page',
        dialect: postgresDialect,
      }),
    (ports) =>
      withRequestContext(storefrontContext('s1'), () =>
        ports.recordTimeline({ ownerId: 'p1', message: 'edited', changes: [] }),
      ),
  );

  /**
   * Batch 36 — the gift-card and checkout writes.
   *
   * These go through `Query` rather than a bare runner, so the checker builds
   * one the way the composition root does. The scoped-table lists are passed
   * explicitly because `table()` refuses a table that is neither declared
   * scoped nor `scope: 'none'` (B32-002), and a checker that worked around that
   * refusal would be testing a Query the server never builds.
   */
  const { Query } = await import(`${DIST}/core/query/index.js`);
  const { SqlGiftCardRepository } = await import(
    `${DIST}/modules/gift-cards/infrastructure/index.js`
  );
  const { SqlCheckoutRepository } = await import(
    `${DIST}/modules/checkout/infrastructure/index.js`
  );
  const { giftCardsManifest } = await import(`${DIST}/modules/gift-cards/gift-cards.manifest.js`);

  const queryFor = (runner) =>
    new Query(runner, postgresDialect, {
      storeScopedTables: ['gift_cards', 'checkouts', 'checkout_lines'],
      organizationScopedTables: [],
    });

  const cards = (runner) =>
    new SqlGiftCardRepository(runner, postgresDialect, giftCardsManifest.resources[0], queryFor(runner));

  /**
   * The statement the whole module turns on: subtract conditional on there
   * being enough, with the status derived from the balance BEFORE the spend.
   * It carries a CASE, an arithmetic assignment, a comparison between two
   * columns and a `now()` — four things two dialects spell differently, in one
   * write that decides whether a shop is paid twice.
   */
  await collect('giftCards.deduct (conditional balance)', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.deduct('gc1', 2000)),
  );
  await collect('giftCards.refund (bounded by face value)', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.refund('gc1', 2000)),
  );
  await collect('giftCards.findByHash', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.findByHash('deadbeef')),
  );

  /**
   * The four gift-card columns written together — B25-007's lesson, which was
   * one half of a money pair going in without the other.
   */
  await collect(
    'checkout.update (gift card, four columns)',
    (runner) => new SqlCheckoutRepository(queryFor(runner)),
    (repo) =>
      withRequestContext(storefrontContext('s1'), () =>
        repo.update('tok1', {
          giftCard: { cardId: 'gc1', lastFour: 'PN5W', amountMinor: 2000 },
        }),
      ),
  );

  /**
   * Batch 37 — the faceted collection listing (**B36-007**).
   *
   * The statement whose placeholders ran backwards. It is here rather than only
   * in a unit test because this is the one place a real parser sees it, and
   * because the assertion above turns it into a permanent check on the shape:
   * a subject expression carrying its own value, followed by an IN list.
   */
  const { SqlStorefrontData } = await import(`${DIST}/storefront/infrastructure/sql-storefront-data.js`);
  const { parseFilterCriteria } = await import(`${DIST}/storefront/domain/facets.js`);

  await collect(
    'storefront.productsOfCollection (facet, B36-007)',
    (runner) => new SqlStorefrontData(runner, 'stores.example', postgresDialect),
    (data) =>
      withRequestContext(storefrontContext('s1'), () =>
        data.productsOfCollection(
          'all',
          parseFilterCriteria('filter.p.product_type=Shirts&filter.p.vendor=Atelier'),
        ),
      ),
  );

  let failed = 0;
  console.log(`\nRunning ${cases.length} adapter statements on Postgres (${DATABASE})\n`);

  for (const [index, { label, sql, parameters }] of cases.entries()) {
    try {
      /**
       * Placeholders ascend, checked on EVERY statement — **B37-001**.
       *
       * Postgres numbers its placeholders, so `$4` appearing before `$3` means
       * a value was bound at a different moment than its slot was written. That
       * is not a syntax error and Postgres will happily run it: B36-007 was a
       * facet predicate reading `LOWER(COALESCE(product_type, 'Shirts')) IN
       * (LOWER(''))`, which parses, runs, raises nothing and returns no rows.
       * A checker that only asks "does this execute" says `ok` to it.
       *
       * Free to apply here because the statements are already collected, and it
       * covers every construct any repository builds rather than the handful a
       * unit test thought to enumerate. MySQL cannot be checked this way at all
       * — every placeholder is `?` — which is the whole reason the bug survived
       * six batches on a MySQL install.
       */
      assertPlaceholdersAscend(sql, parameters ?? [], label);
      runStatement(sql, parameters ?? [], index);
      console.log(`  ${green('ok')}    ${label}`);
    } catch (error) {
      failed += 1;
      const detail = String(error.stderr ?? error.message)
        .split('\n')
        .filter((line) => line.trim() !== '')
        .slice(0, 2)
        .join(' / ');
      console.log(`  ${red('FAIL')}  ${label}`);
      console.log(`        ${dim(sql.replace(/\s+/g, ' ').slice(0, 160))}`);
      console.log(`        ${red(detail)}`);
    }
  }

  console.log(
    failed === 0
      ? green(`\nAll ${cases.length} statements parse and run on Postgres.\n`)
      : red(`\n${failed} of ${cases.length} statements failed on Postgres.\n`),
  );
  process.exit(failed === 0 ? 0 : 1);
}

await main();
