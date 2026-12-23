/**
 * Storefront · domain/followed-references.ts
 * How much of what fields point at one page may load.
 *
 * A theme decides what is read, and a list of entries whose entries hold lists
 * of entries multiplies. Each different entry or file is loaded once per page
 * and counted once; past the limit the rest are treated as if they were not
 * there, so a page stays a page rather than running out of time.
 * Layer: domain (pure).
 */

export const FOLLOWED_REFERENCES = {
  /** Different entries and files on one page, together. */
  perPage: 256,
  /** An entry, an entry it names, and so on. */
  depth: 4,
} as const;

export interface ReferenceBudget {
  left: number;
}

export const referenceBudget = (): ReferenceBudget => ({ left: FOLLOWED_REFERENCES.perPage });

/** Loads by id, once each, in the order asked, for as long as the budget lasts. */
export function followReferences<T extends { readonly id: string }>(
  load: (ids: readonly string[]) => Promise<readonly T[]>,
  budget: ReferenceBudget,
): (ids: readonly string[]) => Promise<readonly T[]> {
  const known = new Map<string, Promise<T | null>>();
  return async (ids) => {
    const fresh = [...new Set(ids)].filter((id) => !known.has(id)).slice(0, budget.left);
    if (fresh.length > 0) {
      budget.left -= fresh.length;
      const rows = load(fresh).then((found) => new Map(found.map((row) => [row.id, row])));
      for (const id of fresh) known.set(id, rows.then((found) => found.get(id) ?? null));
    }
    const found = await Promise.all(ids.map((id) => known.get(id) ?? null));
    return found.filter((row): row is Awaited<T> & T => row !== null);
  };
}
