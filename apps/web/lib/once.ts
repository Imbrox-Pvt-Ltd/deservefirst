/**
 * Web · lib/once.ts
 * Does a write once, however often the browser sends it.
 *
 * A browser that finds a kept connection closed sends the request again by
 * itself, a POST too, and says nothing about it. When the first one had got
 * through, a new post was there twice. The copy carries the same id, so it is
 * given the first one's answer. Pressing Save again makes a new id.
 *
 * Kept in memory for a few minutes, so another process does not know of it.
 * Layer: web/lib (server only).
 */

const KEPT_MS = 10 * 60 * 1000;
const MOST = 5_000;

const place = globalThis as { dfOnce?: Map<string, { answer: Promise<unknown>; until: number }> };
const kept = (place.dfOnce ??= new Map());

/** `person` is whoever asks: nobody is given another's answer. */
export function once<T>(person: string, id: string | null, run: () => Promise<T>): Promise<T> {
  if (!id || !person) return run();
  const key = `${person}:${id.slice(0, 64)}`;
  const now = Date.now();
  const before = kept.get(key);
  if (before && before.until > now) return before.answer as Promise<T>;
  for (const [old, { until }] of kept) {
    if (kept.size < MOST && until > now) break;
    kept.delete(old);
  }
  const answer = run();
  // A failure is kept too: it may have been done, so it is not done again.
  answer.catch(() => undefined);
  kept.set(key, { answer, until: now + KEPT_MS });
  return answer;
}
