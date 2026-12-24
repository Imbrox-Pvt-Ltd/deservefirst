/**
 * Storefront · domain/followed-references.ts
 * How much of what fields point at one page may load.
 *
 * A theme decides what is read, and a list of entries whose entries hold lists
 * of entries multiplies. Each different record is counted once per page; past
 * the limit the rest are treated as if they were not there, so a page stays a
 * page rather than running out of time.
 * Layer: domain (pure).
 */

import { FOLLOWED_REFERENCES, type ReferenceLimit } from '@deservefirst/contracts';

export { FOLLOWED_REFERENCES };

export interface ReferenceBudget {
  left: number;
  /** Records that may still be read early, on the guess that the theme goes on. */
  ahead: number;
  /** Items of lists that may still be printed. */
  shown: number;
  /** The limits at which something was left out, which the theme editor tells the merchant. */
  readonly cut: Set<ReferenceLimit>;
}

export const referenceBudget = (): ReferenceBudget => ({
  left: FOLLOWED_REFERENCES.perPage,
  ahead: FOLLOWED_REFERENCES.perPage * 3,
  shown: FOLLOWED_REFERENCES.shown,
  cut: new Set(),
});

/** Notes the limit at which a drop left something out. */
export const noteCut = (load: Readonly<Record<string, unknown>>, limit: ReferenceLimit): void =>
  (load.referencesCut as ((limit: ReferenceLimit) => void) | undefined)?.(limit);

/** Whether this many more items of lists may be printed. They are counted if so, and noted if not. */
export function spendShown(budget: ReferenceBudget, many: number): boolean {
  if (budget.shown < many) {
    budget.cut.add('shown');
    return false;
  }
  budget.shown -= many;
  return true;
}

export interface FollowedReferences<T> {
  /** By id, once each, in the order asked, for as long as the budget lasts. */
  (ids: readonly string[]): Promise<readonly T[]>;
  /**
   * Reads in one go what a loop is about to ask for one at a time, and gives
   * those there are. Counts nothing: a record counts when a theme reads it.
   */
  readonly ahead: (ids: readonly string[]) => Promise<readonly T[]>;
  /** Records a loop already holds, counted, so that a field naming one loads nothing. */
  readonly holding: <Held extends T>(rows: readonly Held[]) => readonly Held[];
}

export function followReferences<T extends { readonly id: string }>(
  load: (ids: readonly string[]) => Promise<readonly T[]>,
  budget: ReferenceBudget,
): FollowedReferences<T> {
  const known = new Map<string, Promise<T | null>>();
  const counted = new Set<string>();

  const fetch = (ids: readonly string[]): void => {
    if (ids.length === 0) return;
    const rows = load(ids).then((found) => new Map(found.map((row) => [row.id, row])));
    // Awaited below or by a later read; a page that stops early must not crash.
    rows.catch(() => undefined);
    for (const id of ids) known.set(id, rows.then((found) => found.get(id) ?? null));
  };
  const heldOf = async (ids: readonly string[]): Promise<readonly T[]> => {
    const found = await Promise.all(ids.map((id) => known.get(id) ?? null));
    return found.filter((row): row is Awaited<T> & T => row !== null);
  };
  /** Whether this record may be shown, counting it the first time. */
  const count = (id: string): boolean => {
    if (counted.has(id)) return true;
    if (budget.left <= 0) {
      budget.cut.add('perPage');
      return false;
    }
    budget.left -= 1;
    counted.add(id);
    return true;
  };

  const follow = async (ids: readonly string[]): Promise<readonly T[]> => {
    const shown = ids.filter(count);
    fetch([...new Set(shown)].filter((id) => !known.has(id)));
    return heldOf(shown);
  };

  return Object.assign(follow, {
    ahead: async (ids: readonly string[]): Promise<readonly T[]> => {
      const asked = [...new Set(ids)];
      const fresh = asked.filter((id) => !known.has(id)).slice(0, Math.min(budget.left, budget.ahead));
      budget.ahead -= fresh.length;
      fetch(fresh);
      return heldOf(asked);
    },
    holding: <Held extends T>(rows: readonly Held[]): readonly Held[] =>
      rows.filter((row) => {
        if (!count(row.id)) return false;
        if (!known.has(row.id)) known.set(row.id, Promise.resolve(row));
        return true;
      }),
  });
}
