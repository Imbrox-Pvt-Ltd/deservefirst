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
import { col, compare, inList, not, or, type Condition, Query } from '../query';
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
  condition?: Condition,
): Promise<number | null> {
  requireStoreContext(`platform.setup.${table}`);

  const counting = new Query(executor, dialect, { storeScopedTables: [table] })
    .table(table)
    .whereNull('deleted_at');
  for (const [column, value] of Object.entries(where)) counting.where(column, value);
  if (condition) counting.whereCondition(condition);

  try {
    return await counting.count();
  } catch {
    /**
     * Null rather than a throw, and rather than zero.
     *
     * A step whose table does not exist yet — a module not installed — is a
     * step this guide cannot answer, and zero would be an answer: it would tell
     * a merchant they have none of something they cannot have any of. The
     * caller renders "unknown" for null.
     */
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
  const storeId = requireStoreContext('platform.setup.store').storeId as string;

  /**
   * `scope: 'none'` because `stores` is the table that DEFINES a store rather
   * than one scoped by it — the id IS the predicate, as the comment above says.
   */
  return (
    (await new Query(executor, dialect, { storeScopedTables: [] })
      .table<Record<string, unknown>>('stores', { scope: 'none' })
      .where('id', storeId)
      .first()) ?? null
  );
}

/** The menus the platform makes with every store. */
const FIRST_MENUS = ['main-menu', 'footer'];

export async function setupSteps(
  executor: QueryExecutor,
  dialect: SqlDialect,
  handle: string,
  /** Whether the store has a module; a step for one it lacks is not offered. */
  has: (moduleId: string) => Promise<boolean> = async () => true,
): Promise<readonly SetupStep[]> {
  const store = await storeRow(executor, dialect);

  const count = async (
    moduleId: string,
    table: string,
    where?: Readonly<Record<string, string>>,
    condition?: Condition,
  ) => ((await has(moduleId)) ? countFor(executor, dialect, table, where, condition) : null);
  // Every store starts with a theme and two menus. A later version is somebody's own work on one.
  const changed = compare(col('version'), '>', 1);

  const [products, posts, pages, domains, providers, opened, themes, touchedThemes, ownMenus] = await Promise.all([
    count('catalog', 'products'),
    count('content', 'blog_posts'),
    count('content', 'pages'),
    count('storefront', 'store_domains'),
    // `active`, not `status` — the column this table actually has. Asking for a
    // column that does not exist made the question unanswerable and quietly
    // dropped the step, which is the failure mode `countFor` returning null is
    // designed to make visible rather than to hide.
    count('payments', 'payment_providers', { active: '1' }),
    count('storefront', 'storefront_access', { state: 'open' }),
    count('storefront', 'themes'),
    count('storefront', 'themes', {}, changed),
    count('content', 'menus', {}, or(changed, not(inList(col('handle'), FIRST_MENUS)))),
  ]);

  const base = `/store/${handle}`;

  /**
   * A step is only offered when its question was answerable. Dropping it beats
   * showing it as permanently unfinished, which is how a merchant learns to
   * ignore the whole card.
   */
  const step = (count: number | null, entry: Omit<SetupStep, 'done'>): SetupStep | null =>
    count === null ? null : { ...entry, done: count > 0 };

  // Words travel as catalogue keys; the home page says them in its own language.
  return [
    step(products, {
      id: 'add-product',
      label: 'setup.addProduct.label',
      description: 'setup.addProduct.description',
      href: `${base}/products/new`,
      permission: 'catalog.write',
      action: 'setup.addProduct.action',
      art: 'product',
    }),
    // A shop starts with a product; a site without one starts with a post.
    products === null
      ? step(posts, {
          id: 'write-post',
          label: 'setup.writePost.label',
          description: 'setup.writePost.description',
          href: `${base}/content/articles/new`,
          permission: 'content.manage',
          action: 'setup.writePost.action',
          art: 'writing',
        })
      : null,
    // A second theme, or work on the first, is a choice. The one a store starts with is not.
    step(themes === null || touchedThemes === null ? null : Math.max(themes - 1, 0) + touchedThemes, {
      id: 'choose-design',
      label: 'setup.design.label',
      description: 'setup.design.description',
      href: `${base}/themes`,
      permission: 'store.themes.manage',
      action: 'setup.design.action',
      art: 'design',
    }),
    {
      id: 'name-store',
      label: 'setup.nameStore.label',
      description: 'setup.nameStore.description',
      /**
       * A handle-shaped name is not a name. Stores are created with their
       * handle as a placeholder, so comparing to it is what distinguishes a
       * merchant who named their shop from one who has not looked yet.
       */
      done: typeof store?.name === 'string' && store.name.trim() !== '' && store.name !== handle,
      href: `${base}/settings/general`,
      permission: 'store.settings.manage',
      action: 'setup.nameStore.action',
      art: 'name',
    },
    step(providers, {
      id: 'set-up-payments',
      label: 'setup.payments.label',
      description: 'setup.payments.description',
      href: `${base}/settings/payments`,
      permission: 'payments.write',
      action: 'setup.payments.action',
      art: 'payments',
    }),
    step(ownMenus, {
      id: 'add-menu',
      label: 'setup.menu.label',
      description: 'setup.menu.description',
      href: `${base}/content/menus`,
      permission: 'content.publish',
      action: 'setup.menu.action',
      art: 'menu',
    }),
    step(domains, {
      id: 'add-domain',
      label: 'setup.domain.label',
      description: 'setup.domain.description',
      href: `${base}/settings/domains`,
      permission: 'store.domains.manage',
      action: 'setup.domain.action',
      art: 'domain',
    }),
    step(pages, {
      id: 'write-page',
      label: 'setup.writePage.label',
      description: 'setup.writePage.description',
      href: `${base}/pages/new`,
      permission: 'content.manage',
      action: 'setup.writePage.action',
      art: 'page',
    }),
    // Last, because it shows everybody what the steps before it made.
    step(opened, {
      id: 'open-store',
      label: 'setup.openStore.label',
      description: 'setup.openStore.description',
      href: `${base}/online_store/preferences#store-access`,
      permission: 'store.preferences.manage',
      action: 'setup.openStore.action',
      art: 'open',
    }),
  ].filter((entry): entry is SetupStep => entry !== null);
}
