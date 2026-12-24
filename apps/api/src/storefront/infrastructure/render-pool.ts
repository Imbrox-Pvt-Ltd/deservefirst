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
 *
 * How long a page may wait is a time and not a number: a page is refused when it
 * can no longer be answered in good time, however many wait with it. The numbers
 * only bound the memory. Stores take turns, so the page of a quiet store is next
 * and not behind the crowd of a busy one.
 *
 * Several costly stores at once are the same problem again, so they are counted
 * together: all of them share what one alone would be given, and wait behind
 * every store whose pages have been cheap.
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
  /** For memory only: about what one thread can render while a page waits. */
  readonly queuedPerStore?: number;
  /** In all. Past it, the longest crowd gives up its newest page. */
  readonly queued?: number;
  /** Checks of a whole theme waiting for one store. Each holds the theme. */
  readonly checksPerStore?: number;
  readonly memoryMb?: number;
}

interface Waiting {
  readonly job: ThreadJob;
  readonly limitMs: number;
  readonly settle: (outcome: RenderOutcome<unknown>) => void;
  readonly fail: (error: Error) => void;
  readonly timer: NodeJS.Timeout;
  /** Stops listening for whoever asked to leave. */
  readonly stay: () => void;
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

/** What a store's pages have cost lately. Halved every minute, so it is forgiven. */
interface Cost {
  worked: number;
  pages: number;
  since: number;
}

const START_AGAIN_MS = 30_000;
const COST_HALVES_MS = 60_000;
/** Pages under way may finish this long after the platform is told to stop. */
const LAST_PAGES_MS = 3_000;

export class RenderPool implements RenderThreads {
  private threads: Thread[] = [];
  /** Who waits, by store, the oldest first. A store nobody waits for is not here. */
  private readonly queues = new Map<string, Waiting[]>();
  /** When each waiting store last had a thread, or began to wait. The smallest is next. */
  private readonly turns = new Map<string, number>();
  private started = false;
  private stopping = false;
  private turn = 0;
  private waitingInAll = 0;
  private failedStarts = 0;
  private readonly costs = new Map<string, Cost>();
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

  /**
   * Nothing new, nothing waiting, and a moment for the pages under way.
   *
   * For good: a page asked for afterwards is refused. Rendering it on the
   * thread that asks is what this whole file exists to prevent.
   */
  async stop(): Promise<void> {
    if (this.stopping) return;
    this.stopping = true;
    for (const waiting of [...this.queues.values()].flat()) this.giveUp(waiting);
    for (const until = Date.now() + LAST_PAGES_MS; Date.now() < until; ) {
      if (this.threads.every((thread) => thread.running === null)) break;
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    const threads = this.threads.splice(0);
    for (const thread of threads) {
      const { running } = thread;
      this.release(thread);
      running?.settle({ kind: 'busy' });
    }
    await Promise.all(threads.map((thread) => thread.worker.terminate()));
  }

  render(job: RenderJob, gone?: AbortSignal): Promise<RenderOutcome> | null {
    return this.ask(job, gone);
  }

  /** `gone` fires when nobody waits for the answer any more: the place is free at once. */
  ask<T>(job: ThreadJob, gone?: AbortSignal): Promise<RenderOutcome<T>> | null {
    if (this.stopping || gone?.aborted) return Promise.resolve({ kind: 'busy' });
    if (!this.started) return null;
    if (!this.roomFor(job)) return Promise.resolve({ kind: 'busy' });

    return new Promise<RenderOutcome<T>>((settle, fail) => {
      const waiting: Waiting = {
        job,
        limitMs: 'limitMs' in job ? job.limitMs : this.options.limitMs,
        settle: settle as Waiting['settle'],
        fail,
        timer: setTimeout(() => this.giveUp(waiting), this.options.queueMs ?? 5_000),
        stay: () => gone?.removeEventListener('abort', leave),
      };
      const leave = () => this.giveUp(waiting);
      gone?.addEventListener('abort', leave, { once: true });
      const queue = this.queues.get(job.storeId);
      if (queue) queue.push(waiting);
      else {
        this.queues.set(job.storeId, [waiting]);
        // A store that had a thread a moment ago does not go first by coming back.
        if (!this.turns.has(job.storeId)) this.turns.set(job.storeId, ++this.turn);
      }
      this.waitingInAll += 1;
      this.next();
    });
  }

  /** Whether one more may wait. When all places are taken, the longest crowd makes one. */
  private roomFor(job: ThreadJob): boolean {
    const own = this.queues.get(job.storeId) ?? [];
    if (own.length >= (this.options.queuedPerStore ?? 500)) return false;
    if (isCheck(job)) {
      const checks = own.filter((waiting) => isCheck(waiting.job)).length;
      if (checks >= (this.options.checksPerStore ?? 5)) return false;
    }
    if (this.waitingInAll < (this.options.queued ?? 2_000)) return true;
    let longest = own;
    for (const queue of this.queues.values()) if (queue.length > longest.length) longest = queue;
    if (longest.length <= own.length + 1) return false;
    this.giveUp(longest[longest.length - 1] as Waiting);
    return true;
  }

  private giveUp(waiting: Waiting): void {
    this.leave(waiting);
    waiting.settle({ kind: 'busy' });
  }

  /** Out of the queue, for a thread or for good. */
  private leave(waiting: Waiting): void {
    clearTimeout(waiting.timer);
    waiting.stay();
    const { storeId } = waiting.job;
    const queue = this.queues.get(storeId);
    const index = queue?.indexOf(waiting) ?? -1;
    if (!queue || index < 0) return;
    queue.splice(index, 1);
    this.waitingInAll -= 1;
    if (queue.length === 0) this.queues.delete(storeId);
  }

  private spawn(owedBy: string | null = null): void {
    if (this.stopping) return;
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

    this.charge(
      running.job.storeId,
      thread.worker.performance.eventLoopUtilization(running.usage).active,
    );
    this.release(thread);
    if (message.type === 'outcome') running.settle(message.outcome);
    else running.fail(Object.assign(new Error(message.message), { name: message.name }));
    this.next();
  }

  private charge(storeId: string, worked: number): void {
    const now = Date.now();
    const cost = this.costs.get(storeId) ?? { worked: 0, pages: 0, since: now };
    const left = 0.5 ** ((now - cost.since) / COST_HALVES_MS);
    this.costs.delete(storeId);
    this.costs.set(storeId, {
      worked: cost.worked * left + worked,
      pages: cost.pages * left + 1,
      since: now,
    });
    if (this.costs.size > 10_000) this.costs.delete(this.costs.keys().next().value as string);
  }

  /**
   * 0 for a store whose pages are cheap, 1 for one nobody knows yet, 2 for a
   * costly one: much work lately, and much of it for each page. A busy shop does
   * the first without the second.
   */
  private rankOf(storeId: string): 0 | 1 | 2 {
    const cost = this.costs.get(storeId);
    if (!cost) return 1;
    const { limitMs } = this.options;
    const left = 0.5 ** ((Date.now() - cost.since) / COST_HALVES_MS);
    return cost.worked * left > limitMs / 2 && cost.worked / cost.pages > limitMs / 10 ? 2 : 0;
  }

  /** Gives waiting pages to free threads, one store after the other. */
  private next(): void {
    for (;;) {
      const free = this.threads.filter((thread) => thread.ready && thread.running === null);
      if (free.length === 0) return;
      const storeId = this.nextStore();
      if (storeId === null) return;

      const waiting = this.queues.get(storeId)?.[0] as Waiting;
      this.leave(waiting);
      this.turns.delete(storeId);
      this.turns.set(storeId, ++this.turn);
      if (this.turns.size > 10_000) this.turns.delete(this.turns.keys().next().value as string);
      this.run(free.find((thread) => thread.lastStore === storeId) ?? (free[0] as Thread), waiting);
    }
  }

  /**
   * Whose turn it is: cheap stores first, and among equals the one that has gone
   * longest without a thread. One store never takes all, nor all the costly ones
   * together.
   *
   * A store nobody knows yet takes its turn with the cheap ones while no other
   * such store is on a thread. Behind them always, it would wait as long as
   * somebody else's crowd lasts.
   */
  private nextStore(): string | null {
    const holders = this.threads.flatMap(
      (thread) => thread.running?.job.storeId ?? (thread.ready ? null : thread.owedBy) ?? [],
    );
    const costly = holders.filter((holder) => this.rankOf(holder) === 2).length;
    const untried = holders.some((holder) => this.rankOf(holder) !== 0);

    let best: { storeId: string; rank: number; turn: number } | null = null;
    for (const storeId of this.queues.keys()) {
      const known = this.rankOf(storeId);
      const own = holders.filter((holder) => holder === storeId).length;
      if ((known === 2 ? Math.max(own, costly) : own) >= this.perStore) continue;
      const rank = known === 1 && !untried ? 0 : known;
      const turn = this.turns.get(storeId) ?? 0;
      if (!best || rank < best.rank || (rank === best.rank && turn < best.turn)) {
        best = { storeId, rank, turn };
      }
    }
    return best?.storeId ?? null;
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
      this.charge(running.job.storeId, this.options.limitMs);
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
    if (this.stopping) return;
    if (thread.lastStore !== null) {
      this.spawn(thread.owedBy);
      return;
    }
    // It never got as far as rendering, so starting it at once would only spin.
    this.failedStarts += 1;
    setTimeout(() => this.spawn(), Math.min(500 * 2 ** this.failedStarts, START_AGAIN_MS)).unref();
  }
}

const isCheck = (job: ThreadJob): boolean =>
  job.kind === 'install-check' || job.kind === 'publish-check';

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
