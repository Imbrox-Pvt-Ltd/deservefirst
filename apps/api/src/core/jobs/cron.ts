/**
 * Core · jobs/cron.ts
 * When a declared job is next due.
 *
 * `JobDeclaration.schedule` has said "cron expression run by the central
 * scheduler (§35.4)" since the contract was written, and there was no central
 * scheduler — so every job anybody declared would have sat there. This is the
 * smallest thing that makes the field mean something.
 *
 * A DELIBERATE SUBSET of cron, and the subset is the interesting decision. Five
 * fields, and each supports `*`, an exact number, a list (`1,15`), and a step
 * (`*​/5`). No ranges, no names, no `L`, no `#`. A partial implementation that
 * silently accepts what it cannot honour is worse than one that refuses: a job
 * declared `0 9 * * MON` that quietly never runs is indistinguishable from a
 * broken platform, so an expression this cannot evaluate is REFUSED at
 * registration rather than skipped at runtime.
 * Layer: core.
 */

/** Minute, hour, day-of-month, month, day-of-week — the five standard fields. */
const BOUNDS: readonly [number, number][] = [
  [0, 59],
  [0, 23],
  [1, 31],
  [1, 12],
  [0, 6],
];

export class CronError extends Error {
  constructor(expression: string, detail: string) {
    super(`"${expression}" ${detail}`);
    this.name = 'CronError';
  }
}

/** The values one field matches, expanded once so matching is a set lookup. */
function valuesFor(field: string, [min, max]: [number, number], expression: string): Set<number> {
  const values = new Set<number>();

  for (const part of field.split(',')) {
    const [range, step] = part.split('/');
    const every = step === undefined ? 1 : Number(step);
    if (!Number.isInteger(every) || every < 1) {
      throw new CronError(expression, `has a step that is not a positive whole number: "${part}"`);
    }

    if (range === '*') {
      for (let value = min; value <= max; value += every) values.add(value);
      continue;
    }

    const exact = Number(range);
    if (!Number.isInteger(exact) || exact < min || exact > max) {
      throw new CronError(
        expression,
        `has "${part}", which this scheduler cannot evaluate — it supports *, a number, a list and a step, and refuses anything else rather than silently never running`,
      );
    }
    /**
     * "From here on" ONLY when a step was written.
     *
     * `30/15` means 30, 45; plain `30` means 30 and nothing else. Expanding
     * both the same way made `30 * * * *` match every minute from 30 to 59 —
     * a job declared hourly that ran thirty times an hour, which the test
     * above caught and no amount of reading would have.
     */
    if (step === undefined) {
      values.add(exact);
    } else {
      for (let value = exact; value <= max; value += every) values.add(value);
    }
  }

  return values;
}

export interface CronSchedule {
  matches(at: Date): boolean;
}

export function parseCron(expression: string): CronSchedule {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) {
    throw new CronError(expression, `has ${fields.length} fields; a schedule needs 5`);
  }

  const sets = fields.map((field, index) => valuesFor(field, BOUNDS[index]!, expression));

  return {
    matches(at: Date): boolean {
      /**
       * Day-of-month and day-of-week are OR-ed when both are restricted, which
       * is what cron does and surprises everybody who assumes AND.
       */
      const [minute, hour, dayOfMonth, month, dayOfWeek] = sets as Set<number>[];
      const dayRestricted = fields[2] !== '*' && fields[4] !== '*';
      const dayMatches = dayRestricted
        ? dayOfMonth!.has(at.getUTCDate()) || dayOfWeek!.has(at.getUTCDay())
        : dayOfMonth!.has(at.getUTCDate()) && dayOfWeek!.has(at.getUTCDay());

      return (
        minute!.has(at.getUTCMinutes()) &&
        hour!.has(at.getUTCHours()) &&
        month!.has(at.getUTCMonth() + 1) &&
        dayMatches
      );
    },
  };
}
