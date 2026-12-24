/**
 * Web · lib/once.ts
 * Does a write once, however often the browser sends it.
 *
 * A browser that finds a kept connection closed sends the request again by
 * itself, a POST too, and says nothing about it. When the first one had got
 * through, a new post was there twice. Each request that may write carries an id
 * from `lib/once-id.ts`; the copy carries the same one, and is given the first
 * one's answer. Pressing the button again makes a new id.
 *
 * Kept in memory for a short time, so another process does not know of it.
 * Layer: web/lib (server only).
 */

import { Kept } from './kept';
import { digest, stillFor, type KeptFor } from './kept-for';

const MB = 1024 * 1024;
/** One answer larger than this is not kept, only that it was given. */
const LARGEST = 2 * MB;

interface Done {
  readonly by: KeptFor;
  readonly answer: Promise<unknown>;
}
const place = globalThis as { dfOnce?: Kept<Done> };
const kept = (place.dfOnce ??= new Kept({
  each: 100,
  eachBytes: 4 * MB,
  all: 2_000,
  allBytes: 32 * MB,
  // A browser's own repeat follows at once.
  forMs: 2 * 60 * 1000,
}));

export interface Write<T> {
  /** Null when nobody confirmed who is asking: then nothing is kept. */
  readonly by: KeptFor | null;
  readonly id: string | null;
  /** What is asked for: one press may write several things. */
  readonly what: string;
  readonly sizeOf: (answer: T) => number;
  /** For a copy whose answer was too large to keep. */
  readonly tooLarge: () => Promise<T>;
}

export function once<T>({ by, id, what, sizeOf, tooLarge }: Write<T>, run: () => Promise<T>): Promise<T> {
  if (!by || !id) return run();
  const key = digest(by.place, id, what);
  const before = kept.get(by.person, key);
  if (before && stillFor(before.by, by)) return before.answer as Promise<T>;

  const answer = run();
  // Too much of this person's is at work already: done, only not remembered.
  if (!kept.set(by.person, key, { by, answer }, { atWork: true })) return answer;
  answer.then(
    (value) => {
      const bytes = sizeOf(value);
      if (bytes <= LARGEST) return void kept.set(by.person, key, { by, answer }, { bytes });
      const none = tooLarge();
      none.catch(() => undefined);
      kept.set(by.person, key, { by, answer: none });
    },
    // A failure is kept too: it may have been done, so it is not done again.
    () => void kept.set(by.person, key, { by, answer }),
  );
  return answer;
}
