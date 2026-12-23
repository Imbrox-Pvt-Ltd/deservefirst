/**
 * Core · entity-toolkit/turns.ts
 * Letting other requests in during a long piece of checking.
 *
 * Forty formatted texts take a quarter of a second to clean, and a server that
 * does it in one go answers nobody meanwhile. Work that calls this between its
 * steps stops for whoever is waiting once it has had its share.
 * Layer: core.
 */

import { setImmediate } from 'node:timers/promises';

/** Milliseconds of work before others get a turn. */
const SHARE = 25;

export function inTurns(): () => Promise<void> {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < SHARE) return;
    await setImmediate();
    since = performance.now();
  };
}
