/**
 * Core · entity-toolkit/bounded-pattern.ts
 * Trying a pattern somebody else wrote, for no longer than it deserves.
 *
 * `^(a+)+$` against forty letters takes hours, in one step nothing can
 * interrupt. The engine does stop a script that was given a time limit, even
 * in the middle of a pattern, so the match is made inside one.
 * Layer: core.
 */

import { Script, createContext } from 'node:vm';

const LIMIT_MS = 50;
const TRY = new Script('new RegExp(pattern).test(text)');
const place = createContext(Object.create(null) as Record<string, unknown>);

/** False when it does not match, and when it cannot be decided in time. */
export function matchesPattern(pattern: string, text: string): boolean {
  Object.assign(place, { pattern, text });
  try {
    return TRY.runInContext(place, { timeout: LIMIT_MS }) as boolean;
  } catch (error) {
    if ((error as { code?: string }).code === 'ERR_SCRIPT_EXECUTION_TIMEOUT') return false;
    throw error;
  } finally {
    Object.assign(place, { pattern: '', text: '' });
  }
}
