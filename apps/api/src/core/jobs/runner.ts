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
 * A failing job does not stop the others, and does not stop itself forever. It
 * is logged, counted, and tried again at its next due minute — one broken job
 * must not take a platform's scheduling down with it.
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

interface Scheduled {
  readonly definition: JobDefinition;
  readonly cron: CronSchedule;
  /** The minute this last ran in, so one minute cannot fire twice. */
  lastMinute: string;
  running: boolean;
  failures: number;
}

/** The minute a moment falls in, as a key. Seconds and below are irrelevant. */
function minuteKey(at: Date): string {
  return `${at.getUTCFullYear()}-${at.getUTCMonth()}-${at.getUTCDate()}-${at.getUTCHours()}-${at.getUTCMinutes()}`;
}

export class JobRunner {
  private readonly jobs: Scheduled[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(private readonly ports: JobRunnerPorts) {}

  /**
   * Registers a job, refusing a schedule this scheduler cannot evaluate.
   *
   * At registration rather than at runtime, deliberately: a bad expression
   * should stop a deploy, not quietly mean "never".
   */
  register(definition: JobDefinition): void {
    const cron = parseCron(definition.schedule);
    this.jobs.push({
      definition,
      cron,
      // Never-run rather than "ran this minute": a job whose minute is due when
      // the process starts should run, not wait a whole cycle.
      lastMinute: '',
      running: false,
      failures: 0,
    });
  }

  get registered(): readonly string[] {
    return this.jobs.map((job) => job.definition.key);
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
      if (job.running) continue;
      if (job.lastMinute === minute) continue;
      if (!job.cron.matches(at)) continue;

      job.lastMinute = minute;
      job.running = true;
      ran.push(job.definition.key);

      try {
        await job.definition.run();
        job.failures = 0;
      } catch (error) {
        job.failures += 1;
        /**
         * Logged and counted, never rethrown. The alternative is one module's
         * broken job taking every other module's schedule with it.
         */
        this.ports.warn(
          `[jobs] ${job.definition.key} failed (${job.failures} in a row)`,
          error,
        );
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
    this.ports.info(`[jobs] scheduler started — ${this.jobs.length} job(s)`);
    this.timer = setInterval(() => {
      void this.tick().catch((error) => this.ports.warn('[jobs] tick failed', error));
    }, intervalMs);
    // Never hold the process open for a scheduler.
    this.timer.unref?.();
  }

  stop(): void {
    if (!this.timer) return;
    clearInterval(this.timer);
    this.timer = null;
  }
}
