'use server';

/**
 * Web · app/actions/store-lookup.ts
 * What the search over a screen finds while somebody types. Reads only, with
 * the person's own rights, in the store their session is on.
 * Layer: web/actions.
 */

import { kindsFor, lookUpIn, type SearchGroup } from '../../lib/store-lookup';
import { readSession } from '../../lib/stores';

const PER_KIND = 4;
const TERM_MAX = 200;

export async function lookUpInStore(
  handle: string, term: string, kind: string | null,
): Promise<readonly SearchGroup[]> {
  const words = String(term).trim().slice(0, TERM_MAX);
  const read = await readSession();
  // Not "nothing found": the search says that it could not look.
  if (read.kind === 'failed') throw read.error;
  if (!words || read.kind !== 'session') return [];
  const { session } = read;
  // The page is on another store than the session: what it found would open there.
  if (session.stores.find((store) => store.id === session.storeId)?.handle !== handle) return [];
  const kinds = await kindsFor(session.permissions);
  return lookUpIn(kind ? kinds.filter(({ id }) => id === kind) : kinds, handle, words, PER_KIND);
}
