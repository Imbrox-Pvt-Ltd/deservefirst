/**
 * Core · platform/setup-guide.ts
 * What a new store still has to do before it can sell.
 *
 * The reference's home leads with this — the only admin home in the capture is
 * a brand-new store's, and it is a set-up guide, not a metrics board. This
 * platform had metrics and nothing else, so the screen a merchant sees on day
 * one answered a question they do not have yet ("how many drafts?") and none of
 * the ones they do ("what do I do first?").
 *
 * Every step is answered by ASKING, on every render. There is no stored
 * "completed" flag and deliberately so: a remembered tick is how a guide ends
 * up telling somebody they have added a product months after they deleted it.
 * The cost is a handful of counts on the home screen; the benefit is a guide
 * that cannot lie.
 *
 * Steps a merchant cannot act on are not shown at all rather than shown as
 * permanently unfinished — a checklist with an item nobody can tick is a
 * checklist people learn to ignore.
 * Layer: core.
 */

import type { SetupStep } from '../dashboard';
import type { QueryExecutor } from '../list-engine';
import type { SqlDialect } from '../list-engine/dialect';
import { Binder } from '../database/bind';
import { requireStoreContext } from '../tenant-context';

/**
 * One count, or NULL when the question cannot be asked.
 *
 * Null rather than zero, and the distinction is the whole reason this returns
 * what it does. The first cut caught every failure and reported 0, so a missing
 * table produced a step that said "you have not added a domain" when the truth
 * was "this platform cannot tell you". A checklist that reports unanswerable as
 * undone sends merchants to do work they may already have done.
 */
async function countFor(
  executor: QueryExecutor,
  dialect: SqlDialect,
  table: string,
  where: Readonly<Record<string, string>> = {},
): Promise<number | null> {
  const q = (name: string) => dialect.quoteIdentifier(name);
  const bind = new Binder(dialect);
  const storeId = requireStoreContext(`platform.setup.${table}`).storeId as string;

  const conditions = [
    `${q('store_id')} = ${bind.add(storeId)}`,
    `${q('deleted_at')} IS NULL`,
    ...Object.entries(where).map(([column, value]) => `${q(column)} = ${bind.add(value)}`),
  ];

  const statement = bind.finish(
    `SELECT COUNT(*) AS total FROM ${q(table)} WHERE ${conditions.join(' AND ')}`,
  );
  try {
    const rows = await executor.query<{ total: number | string }>(
      statement.sql,
      statement.parameters,
    );
    return Number(rows[0]?.total ?? 0);
  } catch {
    return null;
  }
}

/**
 * The store's own row, for the questions that are about the shop rather than
 * its contents. Not store-scoped by predicate because the id IS the predicate.
 */
async function storeRow(
  executor: QueryExecutor,
  dialect: SqlDialect,
): Promise<Record<string, unknown> | null> {
  const q = (name: string) => dialect.quoteIdentifier(name);
  const bind = new Binder(dialect);
  const storeId = requireStoreContext('platform.setup.store').storeId as string;
  const statement = bind.finish(
    `SELECT * FROM ${q('stores')} WHERE ${q('id')} = ${bind.add(storeId)} LIMIT 1`,
  );
  const rows = await executor.query<Record<string, unknown>>(statement.sql, statement.parameters);
  return rows[0] ?? null;
}

export async function setupSteps(
  executor: QueryExecutor,
  dialect: SqlDialect,
  handle: string,
): Promise<readonly SetupStep[]> {
  const store = await storeRow(executor, dialect);

  const [products, pages, domains, providers] = await Promise.all([
    countFor(executor, dialect, 'products'),
    countFor(executor, dialect, 'pages'),
    countFor(executor, dialect, 'store_domains'),
    // `active`, not `status` — the column this table actually has. Asking for a
    // column that does not exist made the question unanswerable and quietly
    // dropped the step, which is the failure mode `countFor` returning null is
    // designed to make visible rather than to hide.
    countFor(executor, dialect, 'payment_providers', { active: '1' }),
  ]);

  const base = `/store/${handle}`;

  /**
   * A step is only offered when its question was answerable. Dropping it beats
   * showing it as permanently unfinished, which is how a merchant learns to
   * ignore the whole card.
   */
  const step = (count: number | null, entry: Omit<SetupStep, 'done'>): SetupStep | null =>
    count === null ? null : { ...entry, done: count > 0 };

  return [
    step(products, {
      id: 'add-product',
      label: 'Add your first product',
      description: 'A title and a price are enough to start — the rest can come later.',
      href: `${base}/products/new`,
    }),
    {
      id: 'name-store',
      label: 'Name your store',
      description: 'Customers see this on your storefront, in emails and at checkout.',
      /**
       * A handle-shaped name is not a name. Stores are created with their
       * handle as a placeholder, so comparing to it is what distinguishes a
       * merchant who named their shop from one who has not looked yet.
       */
      done: typeof store?.name === 'string' && store.name.trim() !== '' && store.name !== handle,
      href: `${base}/settings/general`,
    },
    step(providers, {
      id: 'set-up-payments',
      label: 'Set up payments',
      description: 'Choose how customers pay you before you open.',
      href: `${base}/settings/payments`,
    }),
    step(domains, {
      id: 'add-domain',
      label: 'Add a custom domain',
      description: 'A branded address customers can recognise and trust.',
      href: `${base}/settings/domains`,
    }),
    step(pages, {
      id: 'write-page',
      label: 'Write an About page',
      description: 'The page shoppers look for before they buy from somebody new.',
      href: `${base}/pages/new`,
    }),
  ].filter((entry): entry is SetupStep => entry !== null);
}
