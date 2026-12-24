/**
 * Core · http/large-bodies.ts
 * How many files and other large bodies may be under way at once.
 *
 * Each one is held in memory until it is dealt with, so without a limit one
 * account could send enough of them together to end the process. Counted for
 * the account, for the store and for the process. The last places are kept for
 * stores that have nothing under way, so one store never shuts out the others.
 *
 * Counted before the body is read. A place is given back when the work is done,
 * and a sender too slow to be worth one loses its connection.
 * Layer: core/http.
 */

import type { IncomingMessage } from 'node:http';

import { RateLimitedError } from '../rate-limit/rate-limiter';

export const LARGE_BODIES = { account: 4, store: 6, process: 16, spare: 4 } as const;
/** A body this small is an ordinary request, whatever route it is for. */
export const LARGE_BODY_BYTES = 256 * 1024;

/**
 * How many places a request takes; none for an ordinary one.
 *
 * A file inside JSON is held as sent, as text and as bytes, and a theme is up
 * to 50 MB and copied to the thread that reads it. An unsaid length is the most.
 */
export function largeBodyWeight(
  route: { readonly path: string; readonly streams?: boolean; readonly bodyLimit?: number },
  headers: IncomingMessage['headers'],
): number {
  if (route.streams) return route.path === '/editor/themes' ? 4 : 1;
  const length = Number(headers['content-length'] ?? route.bodyLimit ?? 0);
  if (length <= LARGE_BODY_BYTES) return 0;
  return Math.min(4, Math.ceil(length / (7 * 1024 * 1024)));
}

/** The process is full; nothing about the request is wrong. */
export class BusyError extends Error {
  readonly status = 503;
  constructor(readonly retryAfterSeconds: number) {
    super('The server is busy. Try again in a moment.');
    this.name = 'BusyError';
  }
}

export interface Sender {
  readonly account: string;
  readonly store: string;
}

export class LargeBodies {
  private readonly held = new Map<string, number>();

  constructor(private readonly limits: Record<keyof typeof LARGE_BODIES, number> = LARGE_BODIES) {}

  /**
   * A place, or a refusal. `weight` is how many it takes: a body that is held
   * several times over counts as several. Call what it returns to give it back.
   */
  enter({ account, store }: Sender, weight = 1): () => void {
    const keys = [`account:${account}`, `store:${store}`, 'process'] as const;
    const [byAccount, byStore, byAll] = keys.map((key) => this.held.get(key) ?? 0) as [number, number, number];
    for (const [scope, used, most] of [
      ['account', byAccount, this.limits.account],
      ['store', byStore, this.limits.store],
    ] as const) {
      if (used + weight > most) {
        throw new RateLimitedError(`large-bodies:${scope}`, { allowed: false, remaining: 0, retryAfterSeconds: 2, limit: most });
      }
    }
    if (byAll + weight > this.limits.process - (byStore > 0 ? this.limits.spare : 0)) throw new BusyError(3);

    this.add(keys, weight);
    let given = false;
    return () => {
      if (!given) this.add(keys, -weight);
      given = true;
    };
  }

  private add(keys: readonly string[], weight: number): void {
    for (const key of keys) {
      const now = (this.held.get(key) ?? 0) + weight;
      if (now > 0) this.held.set(key, now);
      else this.held.delete(key);
    }
  }
}

/** Silent for this long, or slower than this over a minute, and it is ended. */
export const ARRIVAL = { silentMs: 20_000, overMs: 60_000, bytesPerSecond: 16 * 1024, everyMs: 5_000 } as const;

/**
 * Ends a request whose body comes too slowly to keep a place for.
 *
 * 16 KB a second is a third of a line of 400 kbit/s, so that three uploads at
 * once still work there: 20 MB takes at most 22 minutes, a gigabyte 18 hours.
 */
export function endIfTooSlow(request: IncomingMessage, rules: Record<keyof typeof ARRIVAL, number> = ARRIVAL): void {
  const { socket } = request;
  const seen = [{ at: Date.now(), bytes: socket.bytesRead }];
  const timer = setInterval(() => {
    if (request.complete || request.destroyed) return clearInterval(timer);
    const now = { at: Date.now(), bytes: socket.bytesRead };
    seen.push(now);
    while (seen.length > 2 && now.at - seen[1]!.at >= rules.overMs) seen.shift();
    const lately = seen.filter((one) => now.at - one.at >= rules.silentMs).at(-1);
    const silent = lately !== undefined && lately.bytes === now.bytes;
    const over = now.at - seen[0]!.at;
    const slow = over >= rules.overMs && ((now.bytes - seen[0]!.bytes) * 1000) / over < rules.bytesPerSecond;
    if (silent || slow) request.destroy();
  }, rules.everyMs);
  timer.unref();
  request.once('close', () => clearInterval(timer));
}
