/**
 * Storefront · domain/render-guard.ts
 * Which templates keep running over the limit, and when to try them again.
 *
 * Three strikes inside a minute and a template rests: nothing is rendered for
 * it, so a store cannot keep a processor busy by being asked again. The rest
 * doubles each time and ends with one attempt. The theme's version is part of
 * the key, so a fixed theme starts clean on its first request and nobody has
 * to reset anything.
 * Layer: domain (pure).
 */

export type RenderProblemReason = 'time' | 'memory' | 'size' | 'crash';

export interface RenderProblem {
  readonly storeId: string;
  /** The theme version it happened in, as the themes table names it. */
  readonly versionRef: string;
  /** The template, section or layout being rendered. */
  readonly template: string;
  /** The file and line the work was in, when the engine could say. */
  readonly where: string | null;
  readonly reason: RenderProblemReason;
  readonly at: number;
}

interface Entry {
  strikes: number;
  firstAt: number;
  restUntil: number;
  restMs: number;
  problem: RenderProblem;
}

const STRIKES = 3;
const WINDOW_MS = 60_000;
const FIRST_REST_MS = 30_000;
const LONGEST_REST_MS = 10 * 60_000;
/** After this long without a strike a template is new again. */
const FORGET_MS = 60 * 60_000;
const MAX_ENTRIES = 5_000;

export class RenderGuard {
  private readonly entries = new Map<string, Entry>();

  constructor(private readonly now: () => number = () => Date.now()) {}

  /** The problem that stops this template being rendered now, or null to go on. */
  resting(key: string): RenderProblem | null {
    const entry = this.entries.get(key);
    if (!entry || entry.restUntil === 0) return null;
    if (this.now() < entry.restUntil) return entry.problem;
    // One attempt. Whoever asks while it runs is still told to wait.
    entry.restUntil = this.now() + FIRST_REST_MS;
    return null;
  }

  secondsLeft(key: string): number {
    return Math.max(1, Math.ceil(((this.entries.get(key)?.restUntil ?? 0) - this.now()) / 1000));
  }

  strike(key: string, problem: Omit<RenderProblem, 'at'>): void {
    const at = this.now();
    const held = this.entries.get(key);
    const stale = !held || (held.restMs === 0 && at - held.firstAt > WINDOW_MS);
    const entry: Entry = stale
      ? { strikes: 0, firstAt: at, restUntil: 0, restMs: 0, problem: { ...problem, at } }
      : held;

    entry.strikes += 1;
    entry.problem = { ...problem, at };
    if (entry.restMs > 0 || entry.strikes >= STRIKES) {
      entry.restMs = Math.min(entry.restMs === 0 ? FIRST_REST_MS : entry.restMs * 2, LONGEST_REST_MS);
      entry.restUntil = at + entry.restMs;
    }

    this.entries.delete(key);
    this.entries.set(key, entry);
    while (this.entries.size > MAX_ENTRIES) {
      this.entries.delete(this.entries.keys().next().value as string);
    }
  }

  /** It rendered. Whatever was held against it is over. */
  passed(key: string): void {
    this.entries.delete(key);
  }

  /** What a merchant should be told about, newest first, one per template. */
  problemsOf(storeId: string): readonly RenderProblem[] {
    const since = this.now() - FORGET_MS;
    const found = new Map<string, RenderProblem>();
    for (const { problem } of this.entries.values()) {
      if (problem.storeId !== storeId || problem.at < since) continue;
      const name = `${problem.versionRef}|${problem.template}`;
      if ((found.get(name)?.at ?? 0) <= problem.at) found.set(name, problem);
    }
    return [...found.values()].sort((left, right) => right.at - left.at);
  }
}
