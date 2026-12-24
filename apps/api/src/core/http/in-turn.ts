/**
 * Core · http/in-turn.ts
 * Work on large bodies that cannot be cut into pieces, one body at a time.
 *
 * Reading twenty megabytes as text, or as JSON, takes a few hundredths of a
 * second in one go. That is not noticed once. A dozen bodies that arrive
 * together did it back to back, and everybody else waited for all of them.
 * Each now leaves as much time to the others as it took itself.
 * Layer: core/http.
 */

import { setTimeout as pause } from 'node:timers/promises';

/** Below this it takes no time worth a turn. */
export const WORTH_A_TURN = 1024 * 1024;
const LONGEST_PAUSE_MS = 250;

let last: Promise<unknown> = Promise.resolve();

export function inTurn<T>(work: () => T): Promise<T> {
  const mine = last.then(() => {
    const from = performance.now();
    try {
      return { done: work(), took: performance.now() - from };
    } catch (error) {
      return { error, took: performance.now() - from };
    }
  });
  last = mine.then(({ took }) => pause(Math.min(took, LONGEST_PAUSE_MS)));
  return mine.then((outcome) => {
    if ('error' in outcome) throw outcome.error;
    return outcome.done as T;
  });
}
