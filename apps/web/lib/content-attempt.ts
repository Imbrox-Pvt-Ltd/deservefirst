/**
 * Web · lib/content-attempt.ts
 * A write that never throws at the form that asked for it.
 *
 * An action that cannot reach the server rejects, and a rejection inside a
 * transition takes the whole screen down with everything typed in it. Here it
 * becomes a refusal like any other, said above a form that is still there.
 * Layer: web/lib.
 */

import type { ContentResult } from './content-admin';

/**
 * The sentence for a write whose action rejected.
 *
 * `fetch` rejects with a TypeError when there was no answer at all. Anything
 * else was an answer that is not ours: most often the sign-in page.
 */
export const unansweredKey = (error: unknown): string =>
  error instanceof TypeError ? 'cms.save.unreachable' : 'cms.save.unreadable';

export async function attempt<T>(run: () => Promise<ContentResult<T>>): Promise<ContentResult<T>> {
  try {
    return await run();
  } catch (error) {
    return { ok: false, reason: unansweredKey(error) };
  }
}
