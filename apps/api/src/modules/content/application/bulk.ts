/**
 * Content · application/bulk.ts
 * One action over many records, answered record by record.
 *
 * Each succeeds or fails alone and the answer names both: "38 of 40 published"
 * is a result, and a rolled-back forty is not what anybody selecting rows
 * expects.
 * Layer: application.
 */

import { BULK_MAX, ContentInvariantError } from '../domain';

export interface BulkResult {
  readonly succeeded: readonly string[];
  readonly failed: readonly {
    readonly id: string;
    readonly reason: string | null;
    readonly message: string;
    /** What the sentence for `reason` is filled in with. */
    readonly params?: Readonly<Record<string, string | number>>;
  }[];
}

/** Errors that answer for one record. Anything else is everybody's problem. */
const REFUSALS = new Set(['ContentInvariantError', 'ContentNotFoundError', 'StaleWriteError']);
/** For refusals that carry no reason of their own. */
const REASONS: Readonly<Record<string, string>> = {
  ContentNotFoundError: 'content.error.gone',
  StaleWriteError: 'content.error.changedSince',
};

export async function eachOf(
  ids: readonly string[],
  act: (id: string) => Promise<void>,
): Promise<BulkResult> {
  const chosen = [...new Set(ids)];
  if (chosen.length === 0 || chosen.length > BULK_MAX) {
    throw new ContentInvariantError(
      'ids',
      `choose between 1 and ${BULK_MAX}`,
      'blogPost.bulk.size',
      { max: BULK_MAX },
    );
  }

  const succeeded: string[] = [];
  const failed: BulkResult['failed'][number][] = [];
  for (const id of chosen) {
    try {
      await act(id);
      succeeded.push(id);
    } catch (error) {
      const refusal = error as Error & { status?: number; reason?: string; params?: Record<string, string | number> };
      if (!REFUSALS.has(refusal.name) && (refusal.status ?? 500) >= 500) throw error;
      failed.push({
        id,
        reason: refusal.reason ?? REASONS[refusal.name] ?? null,
        message: refusal.message,
        ...(refusal.params ? { params: refusal.params } : {}),
      });
    }
  }
  return { succeeded, failed };
}
