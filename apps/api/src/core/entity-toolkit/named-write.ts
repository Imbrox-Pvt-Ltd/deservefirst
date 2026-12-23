/**
 * Core · entity-toolkit/named-write.ts
 * Storing a record under an address the database agrees is free.
 *
 * The list of taken addresses is read first, and is not the last word. Two
 * people may save at once, and the database may hold two spellings to be one:
 * MySQL's collation reads か as が, so a store cannot have both, and the second
 * becomes が-2. The unique index settles it inside the write itself, and an
 * address it refuses is counted as taken.
 * Layer: core.
 */

import { freeHandle } from '@deservefirst/contracts';

const REFUSALS = 20;

/** Whether a write failed because a unique index already holds that value. */
export const isDuplicateKey = (error: unknown): boolean =>
  ['ER_DUP_ENTRY', '23505'].includes(String((error as { code?: unknown } | null)?.code));

/** What an address is made of: the word asked for, and what is known to be in use. */
export interface WantedHandle {
  readonly base: string;
  readonly taken: ReadonlySet<string>;
}

export async function writeNamed<T>({ base, taken }: WantedHandle, write: (handle: string) => Promise<T>): Promise<T> {
  const refused = new Set(taken);
  for (let left = REFUSALS; ; left -= 1) {
    const handle = freeHandle(base, refused);
    try {
      return await write(handle);
    } catch (error) {
      if (left === 0 || !isDuplicateKey(error)) throw error;
      refused.add(handle);
    }
  }
}
