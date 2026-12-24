/**
 * Core · jobs/runner.ts
 * The central scheduler the manifest contract has referred to since it was written.
 *
 * `JobDeclaration` carries a cron expression and `registry.jobs()` has listed
 * them from the beginning; nothing ever ran one. That is why page scheduling
 * could not be built honestly — a "publish on Friday" picker with nothing to
 * publish it is the dead control R5 exists to refuse.
 *
 * Four properties this has to have, and each is a way schedulers go wrong.
 *
 * A job never overlaps itself. A run that takes longer than its interval must
 * not be started again alongside the first, or a "publish due pages" job
 * publishes each page twice.
 *
 * A failing job does not stop the others. It is logged, counted, and tried
 * again at its next due minute — one broken job must not take a platform's
 * scheduling down with it.
 *
 * And it does not retry forever. `maxAttempts` has been on `JobDeclaration`
 * since the manifest contract was written and was READ BY NOTHING: this file
 * counted `failures`, interpolated the count into a log line, and compared it
 * to no ceiling, so a job that threw every minute threw every minute until the
 * process was restarted. `content.publish-scheduled` is declared `* * * * *`,
 * which is 1,440 identical stack traces a day burying every other line in the
 * log. Seven places in the job tests set `maxAttempts`, which made the suite
 * read as coverage for a ceiling that did not exist.
 *
 * At the ceiling a job goes DEAD, and that word is the webhook outbox's
 * (`DeliveryStatus = 'pending' | 'delivered' | 'failed' | 'dead'`) rather than a
 * second vocabulary for one idea. Dead is not silent — it is its own log line,
 * it carries the error that caused it, and it is readable over HTTP, because a
 * job that silently stops is a different defect from one that silently retries
 * and swapping the first for the second would be no fix at all. Nor is it
 * permanent: `revive` clears it, so a database that was down for three minutes
 * does not cost a deploy to recover from.
 *
 * A minute fires once. The tick is deliberately faster than the smallest
 * schedulable unit so a slow event loop cannot skip one, which means the runner
 * has to remember the last minute it ran each job in and refuse a second.
 *
 * And it is off unless switched on. Tests, CLI commands and one-off scripts all
 * construct the platform; none of them should start publishing things.
 * Layer: core.
 */

import { parseCron, type CronSchedule } from './cron';

export interface JobDefinition {
  readonly key: string;
  readonly label: string;
  readonly schedule: string;
  readonly maxAttempts: number;
  run(): Promise<void>;
}

export interface JobRunnerPorts {
  now(): Date;
  warn(message: string, error?: unknown): void;
  info(message: string): void;
}

/**
 * A declaration this scheduler cannot honour.
 *
 * Its own class rather than a plain `Error` for the reason `CronError` is one:
 * boot refuses it, and whoever reads the refusal needs to know it came from the
 * declaration and not from the work.
 */
export class JobDefinitionError extends Error {
  constructor(key: string, detail: string) {
    super(`job "${key}" ${detail}`);
    this.name = 'JobDefinitionError';
  }
}

/**
 * How a job is doing, in the three words an operator needs.
 *
 * `failing` exists separately from `dead` because the interesting moment is the
 * one BEFORE the ceiling — a job on attempt 2 of 3 is the one somebody can
 * still save, and collapsing it into `ok` hides exactly the window where
 * looking helps.
 */
export type JobHealth = 'ok' | 'failing' | 'dead';

/** One job, as a reader outside this file sees it. */
export interface JobState {
  readonly key: string;
  readonly label: string;
  readonly schedule: string;
  readonly maxAttempts: number;
  /** Consecutive failures. Reset by a success and by `revive`. */
  readonly failures: number;
  readonly health: JobHealth;
  /**
   * Why it last failed, as a sentence.
   *
   * Kept because "dead" without a reason sends an operator to read a log they
   * may no longer have — the whole point of the state being observable is that
   * it answers the next question too.
   */
  readonly lastError: string | null;
  readonly deadAt: string | null;
  readonly lastRunAt: string | null;
}

interface Scheduled {
  readonly definition: JobDefinition;
  readonly cron: CronSchedule;
  /** The minute this last ran in, so one minute cannot fire twice. */
  lastMinute: string;
  running: boolean;
  failures: number;
  /** Set once the attempt ceiling is reached; cleared only by `revive`. */
  dead: boolean;
  lastError: string | null;
  deadAt: Date | null;
  lastRunAt: Date | null;
}

/** The message of whatever a job threw, without assuming it threw an Error. */
function reasonOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

/** The minute a moment falls in, as a key. Seconds and below are irrelevant. */
function minuteKey(at: Date): string {
  return `${at.getUTCFullYear()}-${at.getUTCMonth()}-${at.getUTCDate()}-${at.getUTCHours()}-${at.getUTCMinutes()}`;
}

export class JobRunner {
  private readonly jobs: Scheduled[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;
  /** The passes the timer began and that have not ended. */
  private readonly passes = new Set<Promise<void>>();

  constructor(private readonly ports: JobRunnerPorts) {}

  /**
   * Registers a job, refusing a schedule this scheduler cannot evaluate and an
   * attempt ceiling it cannot honour.
   *
   * At registration rather than at runtime, deliberately: a bad expression
   * should stop a deploy, not quietly mean "never".
   *
   * `maxAttempts` is checked here for the same reason. Now that the field is
   * READ, a zero or a negative means "dead before the first run" and a
   * fractional one means a ceiling no integer count can reach — both of which
   * would present as a job that silently never ran, which is the exact failure
   * `parseCron` refuses expressions to avoid.
   */
  register(definition: JobDefinition): void {
    const cron = parseCron(definition.schedule);
    if (!Number.isInteger(definition.maxAttempts) || definition.maxAttempts < 1) {
      throw new JobDefinitionError(
        definition.key,
        `declares maxAttempts ${String(definition.maxAttempts)}; it must be a whole number of at least 1, or the job is dead before it has run once`,
      );
    }
    this.jobs.push({
      definition,
      cron,
      // Never-run rather than "ran this minute": a job whose minute is due when
      // the process starts should run, not wait a whole cycle.
      lastMinute: '',
      running: false,
      failures: 0,
      dead: false,
      lastError: null,
      deadAt: null,
      lastRunAt: null,
    });
  }

  get registered(): readonly string[] {
    return this.jobs.map((job) => job.definition.key);
  }

  /**
   * Every job and how it is doing — what makes the ceiling observable.
   *
   * A ceiling nobody can see is the same defect as no ceiling, one step along:
   * before this, a job that gave up and a job that was never due looked
   * identical from outside the process. `/platform/jobs` serves this.
   */
  get states(): readonly JobState[] {
    return this.jobs.map((job) => ({
      key: job.definition.key,
      label: job.definition.label,
      schedule: job.definition.schedule,
      maxAttempts: job.definition.maxAttempts,
      failures: job.failures,
      health: job.dead ? 'dead' : job.failures > 0 ? 'failing' : 'ok',
      lastError: job.lastError,
      deadAt: job.deadAt?.toISOString() ?? null,
      lastRunAt: job.lastRunAt?.toISOString() ?? null,
    }));
  }

  /**
   * Puts a dead job back in the schedule.
   *
   * The ceiling has to be recoverable without a deploy. The common cause of
   * three consecutive failures is three minutes of a database being down, and
   * a platform whose scheduling stays off until somebody restarts the process
   * has traded "retries forever" for "stops forever", which is not a fix.
   *
   * Returns false for a key nothing registered, so the route above can answer
   * 404 rather than report success for a job that does not exist.
   */
  revive(key: string): boolean {
    const job = this.jobs.find((entry) => entry.definition.key === key);
    if (!job) return false;
    job.dead = false;
    job.failures = 0;
    job.lastError = null;
    job.deadAt = null;
    // Cleared so a revive during the job's own due minute runs it now rather
    // than waiting for the next one — an operator reviving a job is asking for
    // it to run.
    job.lastMinute = '';
    this.ports.info(`[jobs] ${key} revived — back in the schedule`);
    return true;
  }

  /**
   * One pass. Exposed so a test — or an operator — can drive the scheduler
   * without waiting for a wall clock, which is the difference between a
   * schedule that is tested and one that is hoped about.
   */
  async tick(at: Date = this.ports.now()): Promise<readonly string[]> {
    const minute = minuteKey(at);
    const ran: string[] = [];

    for (const job of this.jobs) {
      if (this.stopped) break;
      if (job.running) continue;
      // Checked before the schedule, not after: a dead job is not "not due", it
      // has given up, and the two must not be answered the same way.
      if (job.dead) continue;
      if (job.lastMinute === minute) continue;
      if (!job.cron.matches(at)) continue;

      job.lastMinute = minute;
      job.lastRunAt = at;
      job.running = true;
      ran.push(job.definition.key);

      try {
        await job.definition.run();
        job.failures = 0;
        job.lastError = null;
      } catch (error) {
        job.failures += 1;
        job.lastError = reasonOf(error);
        /**
         * Logged and counted, never rethrown. The alternative is one module's
         * broken job taking every other module's schedule with it.
         */
        this.ports.warn(
          `[jobs] ${job.definition.key} failed (${job.failures} in a row)`,
          error,
        );

        /**
         * The ceiling `maxAttempts` has always declared, now compared to
         * something.
         *
         * Its OWN line rather than a different wording of the failure above,
         * because giving up is a different event from failing and an operator
         * grepping for one must not have to know it was spelled as the other.
         */
        if (job.failures >= job.definition.maxAttempts) {
          job.dead = true;
          job.deadAt = at;
          this.ports.warn(
            `[jobs] ${job.definition.key} is DEAD — gave up after ${job.failures} of ${job.definition.maxAttempts} attempts: ${job.lastError}. It will not run again until it is revived.`,
          );
        }
      } finally {
        job.running = false;
      }
    }

    return ran;
  }

  /**
   * Starts ticking. Every 20 seconds, not every 60: a tick that lands a moment
   * late must not skip the minute it was due in, and `lastMinute` makes the
   * extra passes free.
   */
  start(intervalMs = 20_000): void {
    if (this.timer) return;
    this.stopped = false;
    this.ports.info(`[jobs] scheduler started — ${this.jobs.length} job(s)`);
    this.timer = setInterval(() => {
      const pass: Promise<void> = this.tick()
        .then(() => {}, (error) => this.ports.warn('[jobs] tick failed', error))
        .finally(() => this.passes.delete(pass));
      this.passes.add(pass);
    }, intervalMs);
    // Never hold the process open for a scheduler.
    this.timer.unref?.();
  }

  /** Asked by a long job between two pieces of its work. */
  get stopping(): boolean {
    return this.stopped;
  }

  /** Begins no other job. Resolves when the one under way has ended. */
  async stop(): Promise<void> {
    this.stopped = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    await Promise.all(this.passes);
  }
}
