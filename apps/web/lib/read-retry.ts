/**
 * Web · lib/read-retry.ts
 * One quiet second try for a read the API asked us to repeat later.
 *
 * Reads only. A write that got no answer may still have happened, so repeating
 * one is the person's decision and never this function's.
 *
 * The second try carries its own `signal`. While a page is being drawn, React
 * answers an identical GET from memory, and would hand back the same refusal.
 * Layer: web/lib.
 */

/** Longer than this is not a pause, it is a refusal the reader should see. */
const LONGEST_WAIT_SECONDS = 3;

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export async function withReadRetry(
  method: string | undefined,
  send: (signal?: AbortSignal) => Promise<Response>,
  wait: (ms: number) => Promise<void> = pause,
): Promise<Response> {
  const first = await send();
  if ((method ?? 'GET').toUpperCase() !== 'GET') return first;
  if (first.status !== 429 && first.status !== 503) return first;

  const seconds = Number(first.headers.get('retry-after') ?? Number.NaN);
  if (!(seconds >= 0 && seconds <= LONGEST_WAIT_SECONDS)) return first;
  await wait(seconds * 1000);
  return send(new AbortController().signal);
}
