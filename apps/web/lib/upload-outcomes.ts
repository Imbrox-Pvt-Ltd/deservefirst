/**
 * Web · lib/upload-outcomes.ts
 * How each upload ended, for a browser whose connection was cut before it heard.
 *
 * The browser cannot tell whether a file had all arrived, and sending one again
 * that had could store it twice. This process does know, so the browser asks.
 * Kept in memory for a few minutes: after a restart, or in another process,
 * nothing is known, and the person is told so rather than the file sent again.
 * Layer: web/lib (server only).
 */

import { Kept } from './kept';
import { digest, stillFor, type KeptFor } from './kept-for';

export type UploadOutcome =
  | { readonly state: 'underWay' }
  /** The API was never given the whole file, so sending it again is safe. */
  | { readonly state: 'notStored' }
  | { readonly state: 'answered'; readonly answer: string; readonly status: number }
  | { readonly state: 'notKnown' };

const NOT_KNOWN: UploadOutcome = { state: 'notKnown' };
/** A file's description is about a thousand. A theme's list of warnings can be long. */
const LARGEST = 256 * 1024;
/** Longer than the API is waited for. */
const LONGEST_MS = 12 * 60 * 1000;

export class UploadOutcomes {
  private readonly kept = new Kept<{ readonly by: KeptFor; readonly outcome: UploadOutcome }>({
    // More than one drop of files brings.
    each: 300,
    eachBytes: 1024 * 1024,
    all: 5_000,
    allBytes: 16 * 1024 * 1024,
    forMs: 10 * 60 * 1000,
  });

  set(by: KeptFor, id: string, outcome: UploadOutcome): void {
    const bytes = outcome.state === 'answered' ? outcome.answer.length : 0;
    this.kept.set(by.person, digest(by.place, id), { by, outcome: bytes > LARGEST ? NOT_KNOWN : outcome }, {
      bytes: bytes > LARGEST ? 0 : bytes,
      atWork: outcome.state === 'underWay',
    });
  }

  get size(): number {
    return this.kept.size;
  }

  get(by: KeptFor, id: string): UploadOutcome {
    return this.seen(by, id) ?? NOT_KNOWN;
  }

  /**
   * How this very upload ended, when it has been here before, or null.
   *
   * A browser that finds a kept connection closed sends the request again by
   * itself, body and all. The copy waits here for the first one to end.
   */
  async ended(by: KeptFor, id: string, everyMs = 250): Promise<UploadOutcome | null> {
    for (const giveUp = Date.now() + LONGEST_MS; ; await new Promise((resolve) => setTimeout(resolve, everyMs))) {
      const found = this.seen(by, id);
      if (found?.state !== 'underWay') return found;
      if (Date.now() > giveUp) return NOT_KNOWN;
    }
  }

  private seen(by: KeptFor, id: string): UploadOutcome | null {
    const found = this.kept.get(by.person, digest(by.place, id));
    return found && stillFor(found.by, by) ? found.outcome : null;
  }
}

/** One for the process: the two upload routes may be loaded apart. */
const place = globalThis as { dfUploadOutcomes?: UploadOutcomes };
export const uploadOutcomes = (place.dfUploadOutcomes ??= new UploadOutcomes());
