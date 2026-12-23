/**
 * Core · entity-toolkit/bounded-pattern.ts
 * Trying a pattern a merchant wrote, for no longer than it deserves.
 *
 * `^(a+)+$` against forty letters takes hours in the ordinary engine. This one
 * takes time in step with the text and never more, which costs it look-around
 * and references back. In step is still slow over a long text, so everything
 * one save asks shares one allowance, and running out of it is an answer of
 * its own: a merchant must not be told that a value does not match when nobody
 * finished looking.
 *
 * The only file that knows the library, so that it can be exchanged.
 * Its look-behind option stays off: it is where the library was not linear.
 * Layer: core.
 */

import { Script, createContext } from 'node:vm';

import { RE2JS, RE2JSException } from 're2js';

export const PATTERN_LIMITS = {
  /** Characters in a pattern. */
  length: 200,
  /** Steps it compiles to: `(a{99}){99}` is short and enormous. */
  size: 1_000,
  /** Milliseconds that all patterns of one save may take together. */
  time: 150,
  /** Compiled patterns kept, and the longest text after which one still is. */
  kept: 100,
  keptAfter: 4_096,
} as const;

/** Why a pattern cannot be used. */
export type PatternProblem = 'tooLong' | 'lookAround' | 'unsupported' | 'tooLarge';
export type PatternAnswer = 'matches' | 'differs' | 'tooSlow' | 'unsupported';

/** What is left for the patterns of one save. */
export interface PatternTime {
  left: number;
}

export const patternTime = (): PatternTime => ({ left: PATTERN_LIMITS.time });

const RUN = new Script('run()');
const place = createContext(Object.create(null) as { run?: () => unknown });

/** Null when the time was up. The engine stops a script even in the middle of a step. */
function within<T>(time: PatternTime, run: () => T): { readonly value: T } | null {
  const timeout = Math.floor(time.left);
  if (timeout < 1) return null;
  const started = performance.now();
  place.run = run;
  try {
    return { value: RUN.runInContext(place, { timeout }) as T };
  } catch (error) {
    if ((error as { code?: string }).code !== 'ERR_SCRIPT_EXECUTION_TIMEOUT') throw error;
    time.left = 0;
    return null;
  } finally {
    place.run = undefined;
    time.left -= performance.now() - started;
  }
}

const compiled = new Map<string, RE2JS | PatternProblem>();

function compile(pattern: string): RE2JS | PatternProblem {
  const known = compiled.get(pattern);
  if (known !== undefined) {
    // Moved to the end, so the one unused for longest is the one let go.
    compiled.delete(pattern);
    compiled.set(pattern, known);
    return known;
  }
  const made = build(pattern);
  compiled.set(pattern, made);
  if (compiled.size > PATTERN_LIMITS.kept) compiled.delete(compiled.keys().next().value!);
  return made;
}

function build(pattern: string): RE2JS | PatternProblem {
  try {
    const made = RE2JS.compile(pattern);
    return made.programSize() > PATTERN_LIMITS.size ? 'tooLarge' : made;
  } catch (error) {
    if (!(error instanceof RE2JSException)) throw error;
    if (/invalid repeat count/.test(error.message)) return 'tooLarge';
    return /\(\?<?[=!]/.test(pattern) ? 'lookAround' : 'unsupported';
  }
}

/** Asked when a rule is saved, so nobody meets a broken one while writing content. */
export function patternProblem(pattern: string, time: PatternTime = patternTime()): PatternProblem | null {
  if (pattern.length > PATTERN_LIMITS.length) return 'tooLong';
  const made = within(time, () => compile(pattern));
  if (made === null) return 'tooLarge';
  return typeof made.value === 'string' ? made.value : null;
}

/** Whether the pattern is found anywhere in the text; `^` and `$` hold it to all of it. */
export function tryPattern(pattern: string, text: string, time: PatternTime = patternTime()): PatternAnswer {
  if (pattern.length > PATTERN_LIMITS.length) return 'unsupported';
  const answer = within(time, (): PatternAnswer => {
    const made = compile(pattern);
    if (typeof made === 'string') return 'unsupported';
    return made.matcher(text).find() ? 'matches' : 'differs';
  });
  // One stopped half-way through its own bookkeeping is not used again, and one
  // that read a long text holds up to 8 MB of what it learned from it.
  if (answer === null || text.length > PATTERN_LIMITS.keptAfter) compiled.delete(pattern);
  return answer === null ? 'tooSlow' : answer.value;
}
