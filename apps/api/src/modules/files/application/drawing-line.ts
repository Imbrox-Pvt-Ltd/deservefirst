/**
 * Files · application/drawing-line.ts
 * One drawing is cleaned at a time; the others wait their turn.
 *
 * Cleaning lets other requests in between its pieces. Several at once would
 * each take a piece before anybody else got in, so the wait would grow with
 * every drawing. Stores take turns: ten heavy drawings of one store hold back
 * another store's logo by one of them, not by ten.
 *
 * Shared by the whole process. What waits holds only the bytes that arrived.
 * Layer: application.
 */

import { BusyError } from '../../../core/http/large-bodies';

/** More than may be under way at once, so only a mistake elsewhere meets it. */
const WAITING_MAX = 32;
const WAIT_MS = 30_000;

interface Waiting {
  readonly storeId: string;
  readonly start: () => void;
}

export class DrawingLine {
  private busy = false;
  private waiting: Waiting[] = [];
  /** Stores by when they last had a turn, the latest at the end. */
  private readonly served = new Map<string, true>();

  constructor(
    private readonly waitMs = WAIT_MS,
    private readonly most = WAITING_MAX,
  ) {}

  /** Runs `work` when its turn comes, or refuses with "try again". */
  async run<T>(storeId: string, work: () => Promise<T>): Promise<T> {
    await this.turn(storeId);
    this.served.delete(storeId);
    this.served.set(storeId, true);
    try {
      return await work();
    } finally {
      this.busy = false;
      this.next();
    }
  }

  private turn(storeId: string): Promise<void> {
    if (!this.busy) {
      this.busy = true;
      return Promise.resolve();
    }
    if (this.waiting.length >= this.most) return Promise.reject(new BusyError(5));
    return new Promise((resolve, reject) => {
      const entry: Waiting = {
        storeId,
        start: () => {
          clearTimeout(tooLong);
          resolve();
        },
      };
      const tooLong = setTimeout(() => {
        this.waiting = this.waiting.filter((one) => one !== entry);
        reject(new BusyError(5));
      }, this.waitMs);
      this.waiting.push(entry);
    });
  }

  /** The first in line of the store that has waited longest for a turn. */
  private next(): void {
    const order = [...this.served.keys()];
    const rank = ({ storeId }: Waiting) => order.indexOf(storeId);
    const first = this.waiting.reduce<Waiting | null>((best, one) => (best && rank(best) <= rank(one) ? best : one), null);
    if (first === null) {
      this.served.clear();
      return;
    }
    this.waiting = this.waiting.filter((one) => one !== first);
    this.busy = true;
    first.start();
  }
}
