/**
 * Storefront · application/shared-drawings.ts
 * Readers who want the same page at the same moment wait for one drawing of it.
 *
 * Just after a save no page is kept, and a post that is passed around has many
 * readers. Each of them used to have the page drawn once more.
 *
 * Nobody is handed another reader's answer here. Whoever waited is only told how
 * the drawing ended, and then looks where kept pages are: so what is shared is
 * exactly what the page cache would have given anybody, a nonce of one's own
 * included.
 * Layer: application.
 */

/** Kept: it is in the page cache. Own: a page that cannot be shared. Failed: no page. */
export type DrawingEnd = 'kept' | 'own' | 'failed';

export interface Drawing<T> {
  readonly result: T;
  readonly end: DrawingEnd;
}

interface Shared {
  readonly end: Promise<DrawingEnd>;
  /** Stops the drawing. Fires when the last of its readers has left. */
  readonly left: AbortController;
  readers: number;
}

export class SharedDrawings {
  private readonly running = new Map<string, Shared>();

  /** How many are being drawn now. */
  get size(): number {
    return this.running.size;
  }

  /**
   * Draws, or waits for the one who is drawing.
   *
   * `gone` says that this reader has left. The one who came first leaves like
   * any other: the drawing goes on for as long as somebody waits for it.
   */
  async share<T>(
    key: string,
    gone: AbortSignal | undefined,
    draw: (gone: AbortSignal) => Promise<Drawing<T>>,
  ): Promise<{ readonly mine: T } | { readonly end: DrawingEnd }> {
    const other = this.running.get(key);
    if (other) {
      const stay = this.attend(key, other, gone);
      try {
        return { end: await other.end };
      } finally {
        stay();
      }
    }

    let tell: (end: DrawingEnd) => void = () => undefined;
    const shared: Shared = {
      end: new Promise((resolve) => { tell = resolve; }),
      left: new AbortController(),
      readers: 0,
    };
    this.running.set(key, shared);
    const stay = this.attend(key, shared, gone);
    let end: DrawingEnd = 'failed';
    try {
      const drawing = await draw(shared.left.signal);
      end = drawing.end;
      return { mine: drawing.result };
    } finally {
      stay();
      this.forget(key, shared);
      tell(end);
    }
  }

  /** Counts a reader in, and out again when they leave. Returns how to stop listening. */
  private attend(key: string, shared: Shared, gone: AbortSignal | undefined): () => void {
    shared.readers += 1;
    const leave = () => {
      shared.readers -= 1;
      if (shared.readers > 0) return;
      // Before it stops, so nobody who comes now waits for what will not end well.
      this.forget(key, shared);
      shared.left.abort();
    };
    if (gone?.aborted) leave();
    else gone?.addEventListener('abort', leave, { once: true });
    return () => gone?.removeEventListener('abort', leave);
  }

  private forget(key: string, shared: Shared): void {
    if (this.running.get(key) === shared) this.running.delete(key);
  }
}
