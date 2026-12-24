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

export type UploadOutcome =
  | { readonly state: 'underWay' }
  /** The API was never given the whole file, so sending it again is safe. */
  | { readonly state: 'notStored' }
  | { readonly state: 'answered'; readonly answer: string; readonly status: number }
  | { readonly state: 'notKnown' };

const KEPT_MS = 10 * 60 * 1000;
const MOST = 5_000;
/** Longer than the API is waited for. */
const LONGEST_MS = 12 * 60 * 1000;

export class UploadOutcomes {
  private readonly known = new Map<string, { outcome: UploadOutcome; until: number }>();
  private readonly most: number;
  private readonly now: () => number;

  constructor(most = MOST, now: () => number = Date.now) {
    this.most = most;
    this.now = now;
  }

  /** `person` is whoever sends it: nobody can ask about another's upload. */
  set(person: string, id: string, outcome: UploadOutcome): void {
    const key = `${person}:${id}`;
    this.known.delete(key);
    // The longest without news go first, and those still under way come back when they end.
    for (const [old, { until }] of this.known) {
      if (this.known.size < this.most && until > this.now()) break;
      this.known.delete(old);
    }
    const lasts = outcome.state === 'underWay' ? Number.POSITIVE_INFINITY : this.now() + KEPT_MS;
    this.known.set(key, { outcome, until: lasts });
  }

  get(person: string, id: string): UploadOutcome {
    return this.seen(person, id) ?? { state: 'notKnown' };
  }

  /**
   * How this very upload ended, when it has been here before, or null.
   *
   * A browser that finds a kept connection closed sends the request again by
   * itself, body and all. The copy waits here for the first one to end.
   */
  async ended(person: string, id: string, everyMs = 250): Promise<UploadOutcome | null> {
    for (const giveUp = Date.now() + LONGEST_MS; ; await new Promise((resolve) => setTimeout(resolve, everyMs))) {
      const found = this.seen(person, id);
      if (found?.state !== 'underWay') return found;
      if (Date.now() > giveUp) return { state: 'notKnown' };
    }
  }

  private seen(person: string, id: string): UploadOutcome | null {
    const found = this.known.get(`${person}:${id}`);
    return found && found.until > this.now() ? found.outcome : null;
  }
}

/** One for the process: the two upload routes may be loaded apart. */
const place = globalThis as { dfUploadOutcomes?: UploadOutcomes };
export const uploadOutcomes = (place.dfUploadOutcomes ??= new UploadOutcomes());
