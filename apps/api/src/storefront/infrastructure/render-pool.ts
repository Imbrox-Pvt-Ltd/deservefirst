/**
 * Storefront · infrastructure/render-pool.ts
 * The threads pages are rendered on, and the clock that stops one.
 *
 * One render at a time per thread, so a page that will not end holds nobody
 * else's. One store is given at most half the threads, so there is always one
 * for the others. Within that, the thread that last served a store is used
 * again when it is free: it already holds the theme, compiled.
 *
 * A thread that is stopped cannot be used again, and its replacement takes a
 * second or two to start. Until it has, it counts as held by the store that had
 * the last one stopped, or that store's next page would take the only thread left.
 * Layer: infrastructure.
 */

import { Worker } from 'node:worker_threads';

import type { RenderJob, RenderOutcome, RenderThreads, ThreadJob } from '../api/render-isolation';

/** What a render thread says. */
export type RenderThreadMessage =
  | { readonly type: 'ready' }
  | { readonly type: 'entering'; readonly template: string }
  | { readonly type: 'outcome'; readonly outcome: RenderOutcome<unknown> }
  | { readonly type: 'failed'; readonly name: string; readonly message: string };

export interface RenderPoolOptions {
  /** The compiled file each thread runs. */
  readonly file: string;
  /** Two or more. */
  readonly threads: number;
  /** Working time one page may use before its thread is stopped. */
  readonly limitMs: number;
  /** The longest a page may take in all, most of it waiting for the database. */
  readonly longestMs?: number;
  /** How long a page may wait for a thread. */
  readonly queueMs?: number;
  readonly queuedPerStore?: number;
  readonly memoryMb?: number;
}

interface Waiting {
  readonly job: ThreadJob;
  readonly limitMs: number;
  readonly settle: (outcome: RenderOutcome<unknown>) => void;
  readonly fail: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
}

interface Running extends Waiting {
  readonly startedAt: number;
  readonly usage: ReturnType<Worker['performance']['eventLoopUtilization']>;
  template: string;
  clock: NodeJS.Timeout;
}

interface Thread {
  readonly worker: Worker;
  ready: boolean;
  running: Running | null;
  lastStore: string | null;
  /** While one ends and the next starts: the store whose page it was. */
  owedBy: string | null;
}

const START_AGAIN_MS = 30_000;

export class RenderPool implements RenderThreads {
  private threads: Thread[] = [];
  private queue: Waiting[] = [];
  private started = false;
  private failedStarts = 0;
  private onFirstReady: (() => void) | null = null;
  private readonly perStore: number;

  constructor(private readonly options: RenderPoolOptions) {
    if (options.threads < 2) throw new Error('Rendering needs at least two threads.');
    this.perStore = Math.floor(options.threads / 2);
  }

  /** Resolves once a page can be rendered. */
  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;
    const ready = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error('No render thread started. The error above says why.')),
        START_AGAIN_MS,
      );
      this.onFirstReady = () => {
        clearTimeout(timer);
        resolve();
      };
    });
    for (let index = 0; index < this.options.threads; index++) this.spawn();
    await ready;
  }

  async stop(): Promise<void> {
    this.started = false;
    for (const waiting of this.queue.splice(0)) {
      clearTimeout(waiting.timer);
      waiting.settle({ kind: 'busy' });
    }
    await Promise.all(this.threads.splice(0).map((thread) => thread.worker.terminate()));
  }

  render(job: RenderJob): Promise<RenderOutcome> | null {
    return this.ask(job);
  }

  ask<T>(job: ThreadJob): Promise<RenderOutcome<T>> | null {
    if (!this.started) return null;
    const queued = this.queue.filter((waiting) => waiting.job.storeId === job.storeId).length;
    if (queued >= (this.options.queuedPerStore ?? 20)) return Promise.resolve({ kind: 'busy' });

    return new Promise<RenderOutcome<T>>((settle, fail) => {
      const waiting: Waiting = {
        job,
        limitMs: 'limitMs' in job ? job.limitMs : this.options.limitMs,
        settle: settle as Waiting['settle'],
        fail,
        timer: setTimeout(() => {
          this.queue = this.queue.filter((other) => other !== waiting);
          settle({ kind: 'busy' });
        }, this.options.queueMs ?? 5_000),
      };
      this.queue.push(waiting);
      this.next();
    });
  }

  private spawn(owedBy: string | null = null): void {
    if (!this.started) return;
    const worker = new Worker(this.options.file, {
      resourceLimits: { maxOldGenerationSizeMb: this.options.memoryMb ?? 384 },
    });
    const thread: Thread = { worker, ready: false, running: null, lastStore: null, owedBy };
    this.threads.push(thread);

    worker.on('message', (message: RenderThreadMessage) => this.heard(thread, message));
    worker.on('error', (error: Error & { code?: string }) => {
      if (error.code === 'ERR_WORKER_OUT_OF_MEMORY') this.cutOff(thread, 'memory');
      else {
        // eslint-disable-next-line no-console
        console.error('[storefront] a render thread failed', error);
        this.cutOff(thread, 'crash');
      }
    });
    worker.on('exit', () => this.gone(thread));
  }

  private heard(thread: Thread, message: RenderThreadMessage): void {
    if (message.type === 'ready') {
      thread.ready = true;
      this.failedStarts = 0;
      this.onFirstReady?.();
      this.next();
      return;
    }
    const { running } = thread;
    if (!running) return;
    if (message.type === 'entering') {
      running.template = message.template;
      return;
    }

    this.release(thread);
    if (message.type === 'outcome') running.settle(message.outcome);
    else running.fail(Object.assign(new Error(message.message), { name: message.name }));
    this.next();
  }

  /** Gives waiting pages to free threads, oldest first, one store never taking all. */
  private next(): void {
    for (let index = 0; index < this.queue.length; ) {
      const free = this.threads.filter((thread) => thread.ready && thread.running === null);
      if (free.length === 0) return;

      const waiting = this.queue[index] as Waiting;
      const { storeId } = waiting.job;
      const held = this.threads.filter(
        (thread) =>
          thread.running?.job.storeId === storeId || (!thread.ready && thread.owedBy === storeId),
      ).length;
      if (held >= this.perStore) {
        index++;
        continue;
      }
      this.queue.splice(index, 1);
      clearTimeout(waiting.timer);
      this.run(free.find((thread) => thread.lastStore === storeId) ?? (free[0] as Thread), waiting);
    }
  }

  private run(thread: Thread, waiting: Waiting): void {
    thread.lastStore = waiting.job.storeId;
    thread.running = {
      ...waiting,
      startedAt: Date.now(),
      usage: thread.worker.performance.eventLoopUtilization(),
      template: waiting.job.path,
      clock: setTimeout(() => this.check(thread), waiting.limitMs),
    };
    try {
      thread.worker.postMessage(waiting.job);
    } catch (error) {
      // Something in the job is not plain data. The thread never saw it.
      this.release(thread);
      waiting.fail(error as Error);
    }
  }

  /**
   * The time is up: whose fault is it?
   *
   * Working time is what is limited. A page waiting for a slow database is not
   * a runaway theme, and stopping every thread because of one would turn a slow
   * minute into an outage.
   */
  private check(thread: Thread): void {
    const { running } = thread;
    if (!running) return;
    const worked = thread.worker.performance.eventLoopUtilization(running.usage).active;
    const elapsed = Date.now() - running.startedAt;
    const left = running.limitMs - worked;
    if (left <= 5) {
      this.cutOff(thread, 'time');
      return;
    }
    if (elapsed >= (this.options.longestMs ?? 15_000)) {
      this.release(thread);
      running.settle({ kind: 'busy' });
      this.end(thread, running);
      return;
    }
    running.clock = setTimeout(() => this.check(thread), Math.max(left, 25));
  }

  /** Answers for the page, then stops the thread that was rendering it. */
  private cutOff(thread: Thread, reason: 'time' | 'memory' | 'crash'): void {
    const { running } = thread;
    if (running) {
      this.release(thread);
      running.settle({ kind: 'limited', reason, template: running.template, where: null });
    }
    this.end(thread, running);
  }

  private end(thread: Thread, running: Running | null): void {
    thread.ready = false;
    thread.owedBy ??= running?.job.storeId ?? null;
    void thread.worker.terminate();
  }

  private release(thread: Thread): void {
    if (thread.running) clearTimeout(thread.running.clock);
    thread.running = null;
  }

  private gone(thread: Thread): void {
    if (thread.running) this.cutOff(thread, 'crash');
    this.threads = this.threads.filter((other) => other !== thread);
    if (!this.started) return;
    if (thread.lastStore !== null) {
      this.spawn(thread.owedBy);
      return;
    }
    // It never got as far as rendering, so starting it at once would only spin.
    this.failedStarts += 1;
    setTimeout(() => this.spawn(), Math.min(500 * 2 ** this.failedStarts, START_AGAIN_MS)).unref();
  }
}

/** How many threads to run: what the operator asked for, or what suits the machine. */
export function renderThreadsFrom(
  env: Readonly<Record<string, string | undefined>>,
  processors: number,
  production: boolean,
): number {
  const asked = Number(env.DF_RENDER_THREADS);
  if (Number.isInteger(asked) && asked >= 2) return asked;
  return production ? Math.min(4, Math.max(2, processors - 1)) : 2;
}
