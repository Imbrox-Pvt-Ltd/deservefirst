/**
 * Tools · dialect-check/collect.mjs
 * Asks the migrated repositories for the statements they would run, on a
 * chosen dialect, without executing them.
 *
 * Shared by the Postgres and MariaDB checkers so the two engines are scored
 * against the same adapter statements. A case that exists on one engine
 * and not the other is how a dialect bug hides.
 * Layer: tooling.
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
export const DIST = join(ROOT, 'apps', 'api', 'dist');

/** Records what a repository would run, without running it. */
export function recorder() {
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

/**
 * The adapter statements dialect:check executes.
 *
 * `dialect` is the engine under test. Repositories default to Postgres, so
 * every constructor is handed the dialect explicitly — a checker that forgot
 * would score MySQL SQL against Postgres, or the reverse.
 */
export async function collectCases(dialect) {
  const { withRequestContext, storefrontContext } = await import(
    `${DIST}/core/tenant-context/index.js`
  );

  const cases = [];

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

  const app = (runner) => new SqlAppRepository(runner, dialect);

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

  await collect(
    'content.seo.put (B34-001 upsert)',
    (runner) => new SqlSeoRepository(runner, 'pages_seo', dialect),
    (repo) =>
      withRequestContext(storefrontContext('s1'), () =>
        repo.put('owner-1', {
          title: 'T', description: 'D', canonicalUrl: null, ogImageUrl: null,
          noIndex: false, noFollow: false,
        }),
      ),
  );

  await collect(
    'functions.save (B33-004)',
    (runner) => new SqlDeploymentRepository(runner, dialect),
    (repo) => repo.save({ id: 'f1', status: 'disabled', disabledReason: 'because' }),
  );
  await collect(
    'functions.forPoint',
    (runner) => new SqlDeploymentRepository(runner, dialect),
    (repo) => repo.forPoint('orders.quote.validate'),
  );

  await collect(
    'catalog.replaceVariants (multi-row insert)',
    (runner) => new ProductRepositoryImpl(runner, dialect),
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
    (runner) => new SqlOrderRepository(runner, dialect),
    (repo) => withRequestContext(storefrontContext('s1'), () => repo.linesOf('ord-1')),
  );

  await collect(
    'delivery.rates.list',
    (runner) => new SqlOfflineRateRepository(runner, 's1', dialect),
    (repo) => repo.list(),
  );

  await collect(
    'catalogs.list (forOrganization)',
    (runner) => new SqlCatalogRepository(runner, 'org-1', dialect),
    (repo) => repo.list({ status: 'published' }),
  );

  await collect(
    'files.list (LIKE + search + sort)',
    (runner) => new SqlFileRepository(runner, 's1', dialect),
    (repo) => repo.list({ kind: 'document', search: 'logo', sort: 'largest' }),
  );

  const { SqlWebhookSubscriptionRepository, SqlWebhookDeliveryRepository } = await import(
    `${DIST}/core/webhooks/webhook.repository.js`
  );
  const { SettingsService } = await import(`${DIST}/core/platform-state/settings.service.js`);
  const { countRows } = await import(`${DIST}/core/dashboard/index.js`);
  const { createToolkitPorts } = await import(`${DIST}/core/entity-toolkit/toolkit-ports.js`);
  const { Query, col, compare } = await import(`${DIST}/core/query/index.js`);

  const subs = (runner) => new SqlWebhookSubscriptionRepository(runner, dialect);
  const dels = (runner) => new SqlWebhookDeliveryRepository(runner, dialect);

  const allowed = (runner) => ({ tx: new Query(runner, dialect, { storeScopedTables: [] }) });
  await collect('webhooks.insert', (runner) => [subs(runner), allowed(runner)], ([repo, given]) =>
    withRequestContext(storefrontContext('s1'), () =>
      repo.insert(given, 's1', {
        id: 'w1', appId: 'a1', eventType: 'orders/create', url: 'https://x.test',
        secret: 's', status: 'active', consecutiveFailures: 0, disabledReason: null, version: 1,
      }),
    ),
  );
  await collect('webhooks.listForStore', subs, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.listForStore()),
  );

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
        dialect,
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
      countRows(runner, dialect, 'products', {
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
        dialect,
      }),
    (ports) =>
      withRequestContext(storefrontContext('s1'), () =>
        ports.recordTimeline({ ownerId: 'p1', message: 'edited', changes: [] }),
      ),
  );

  const { Query } = await import(`${DIST}/core/query/index.js`);
  const { SqlGiftCardRepository } = await import(
    `${DIST}/modules/gift-cards/infrastructure/index.js`
  );
  const { SqlCheckoutRepository } = await import(
    `${DIST}/modules/checkout/infrastructure/index.js`
  );
  const { giftCardsManifest } = await import(`${DIST}/modules/gift-cards/gift-cards.manifest.js`);

  const queryFor = (runner) =>
    new Query(runner, dialect, {
      storeScopedTables: ['gift_cards', 'checkouts', 'checkout_lines'],
      organizationScopedTables: [],
    });

  const cards = (runner) =>
    new SqlGiftCardRepository(runner, dialect, giftCardsManifest.resources[0], queryFor(runner));

  await collect('giftCards.deduct (conditional balance)', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.deduct('gc1', 2000)),
  );
  await collect('giftCards.refund (bounded by face value)', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.refund('gc1', 2000)),
  );
  await collect('giftCards.findByHash', cards, (repo) =>
    withRequestContext(storefrontContext('s1'), () => repo.findByHash('deadbeef')),
  );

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

  const { SqlStorefrontData } = await import(`${DIST}/storefront/infrastructure/sql-storefront-data.js`);
  const { parseFilterCriteria } = await import(`${DIST}/storefront/domain/facets.js`);

  await collect(
    'storefront.productsOfCollection (facet, B36-007)',
    (runner) => new SqlStorefrontData(runner, 'stores.example', dialect),
    (data) =>
      withRequestContext(storefrontContext('s1'), () =>
        data.productsOfCollection(
          'all',
          parseFilterCriteria('filter.p.product_type=Shirts&filter.p.vendor=Atelier'),
        ),
      ),
  );

  return cases;
}

/**
 * The gift-card deduct the B26-002 live check executes.
 *
 * Amount 1000 against a card holding 2000: the status CASE asks whether the
 * PRE-spend balance is <= 1000. Postgres answers from the old row. MySQL
 * answers from the old row only when the adapter emits `status` before
 * `balance_minor`. If SET runs left to right in author order, the balance
 * is already 1000 when status is derived and the card is marked `used` with
 * money still on it.
 */
export async function collectGiftCardDeduct(dialect, amountMinor = 1000) {
  const { withRequestContext, storefrontContext } = await import(
    `${DIST}/core/tenant-context/index.js`
  );
  const { Query } = await import(`${DIST}/core/query/index.js`);
  const { SqlGiftCardRepository } = await import(
    `${DIST}/modules/gift-cards/infrastructure/index.js`
  );
  const { giftCardsManifest } = await import(`${DIST}/modules/gift-cards/gift-cards.manifest.js`);

  const runner = recorder();
  const query = new Query(runner, dialect, {
    storeScopedTables: ['gift_cards', 'checkouts', 'checkout_lines'],
    organizationScopedTables: [],
  });
  const repo = new SqlGiftCardRepository(
    runner,
    dialect,
    giftCardsManifest.resources[0],
    query,
  );
  await withRequestContext(storefrontContext('s1'), () => repo.deduct('gc1', amountMinor));
  /**
   * deduct now reads the card back after a successful UPDATE so the journal
   * can post. The recorder reports affectedRows: 1, so that read is collected
   * too. B26-002 is about the UPDATE's SET order, not the follow-up SELECT.
   */
  const update = runner.calls.find((call) => /^\s*UPDATE\b/i.test(call.sql));
  if (!update) {
    throw new Error(
      `giftCards.deduct produced no UPDATE among ${runner.calls.length} statement(s)`,
    );
  }
  return update;
}
