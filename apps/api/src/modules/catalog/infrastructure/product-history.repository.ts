/**
 * Catalog · infrastructure/product-history.repository.ts
 * What has happened to a product, read back at last.
 *
 * **B51-001.** The entity toolkit has written a row to `products_timeline` on
 * every create, every option change and every field edit since the module was
 * built — **7,693 of them in this development database alone** — and the
 * product screen has shown a hardcoded list with one invented entry, "Seed
 * created this product · just now". A merchant looking at a product's history
 * saw the same sentence whatever the product and whatever had been done to it.
 *
 * The same shape as the Metafields panel Batch 50 closed and the SEO panel
 * B41-005 closed before it: a surface that renders convincingly over nothing,
 * beside a table full of the real thing.
 *
 * Modelled on `SqlPageHistoryRepository`, which read `pages_timeline` for the
 * same reason. Kept separate rather than shared because the two modules may not
 * import each other's infrastructure (§14.1) — and the actor resolution below
 * is a catalog decision the page history has not needed yet.
 * Layer: infrastructure.
 */

import { Query } from '../../../core/query';
import type { QueryExecutor } from '../../../core/list-engine';
import type { SqlDialect } from '../../../core/list-engine/dialect';
import { requireStoreContext } from '../../../core/tenant-context';

const TABLE = 'products_timeline';

export interface ProductHistoryEntry {
  readonly id: string;
  readonly message: string;
  /** ISO. The screen decides how to say "three days ago" in the reader's locale. */
  readonly at: string;
  /** `change`, `system`, or whatever the toolkit recorded. */
  readonly kind: string;
  /** Who did it, already resolved to something a person recognises. */
  readonly actorLabel: string;
  readonly changes: readonly { field: string }[];
}

/**
 * How a stored actor id becomes a name.
 *
 * A port because `users` is platform-scoped and the catalog module may not read
 * another module's tables — the same shape the content module uses to name a
 * page's editor. Optional: absent means the stored label is shown as it is,
 * which is what the table has always held.
 */
export type ActorNamePort = (actorId: string) => Promise<string | null>;

export class ProductHistoryRepository {
  private readonly query: Query;

  constructor(
    executor: QueryExecutor,
    dialect: SqlDialect,
    private readonly actorName?: ActorNamePort,
  ) {
    this.query = new Query(executor, dialect, { storeScopedTables: [TABLE] });
  }

  /**
   * The most recent entries for one product, newest first.
   *
   * Bounded, and the bound is the point: a product edited daily for two years
   * has hundreds of rows, and a panel is not a log viewer. The limit is what
   * the screen shows rather than what the merchant may ever see — a full
   * history needs paging and a screen of its own, which is dated rather than
   * half-built here (**B51-002**).
   */
  async forProduct(productId: string, limit = 25): Promise<ProductHistoryEntry[]> {
    requireStoreContext('catalog.products.history');

    const rows = await this.query
      .table<{
        id: string;
        message: string;
        kind: string | null;
        actor_id: string | null;
        actor_label: string | null;
        changes: unknown;
        created_at: string;
      }>(TABLE)
      .select('id', 'message', 'kind', 'actor_id', 'actor_label', 'changes', 'created_at')
      .where('owner_id', productId)
      .orderBy('created_at', 'DESC')
      .limit(limit)
      .get();

    /**
     * Names resolved once per distinct actor, not once per row.
     *
     * A product with forty edits by one person is one lookup, not forty. The
     * stored label is the fallback rather than the source: it holds a user id
     * for anything a person did, and `seed-user created this product` is a
     * merchant reading our primary key.
     */
    const actorIds = [...new Set(rows.map((row) => row.actor_id).filter((id): id is string => !!id))];
    const names = new Map<string, string>();

    if (this.actorName) {
      for (const actorId of actorIds) {
        const name = await this.actorName(actorId);
        if (name) names.set(actorId, name);
      }
    }

    return rows.map((row) => ({
      id: String(row.id),
      message: String(row.message ?? ''),
      at: new Date(String(row.created_at)).toISOString(),
      kind: String(row.kind ?? 'system'),
      actorLabel:
        (row.actor_id ? names.get(row.actor_id) : null) ?? String(row.actor_label ?? 'System'),
      changes: parseChanges(row.changes),
    }));
  }
}

/**
 * The changed fields, ignoring anything that is not a list of them.
 *
 * The column is written by `redactChanges`, so values may already have been
 * removed — only the field NAMES are read here, which is what the screen shows
 * and is the half that cannot leak anything.
 */
function parseChanges(value: unknown): { field: string }[] {
  const raw = typeof value === 'string' ? safeParse(value) : value;
  if (!Array.isArray(raw)) return [];

  return raw
    .filter((entry): entry is { field: unknown } => typeof entry === 'object' && entry !== null)
    .map((entry) => ({ field: String(entry.field ?? '') }))
    .filter((entry) => entry.field !== '');
}

function safeParse(value: string): unknown {
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}
