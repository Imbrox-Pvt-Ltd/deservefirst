/**
 * Core · graceful-stop.ts
 * Leaving when told to: in order, in a stated time, and never without a word.
 *
 * docs/LAUNCH.md gives the service 30 seconds, so the supervisor's own way of
 * ending a program is never needed. Change them together.
 * Layer: core.
 */

/** Requests under way, and jobs, may take this long to finish. */
export const FINISH_MS = 15_000;
/** Then everything else is over by this time, counted from the signal. */
export const GIVE_UP_MS = 25_000;

export interface StopStep {
  /** Reads after "still waiting for". */
  readonly name: () => string;
  readonly run: () => Promise<unknown>;
}

export interface StopPorts {
  log(line: string): void;
  exit(code: number): void;
  readonly giveUpMs?: number;
}

/**
 * What to do with a signal. One is enough: a terminal and the program that
 * started this one often both send it, so a second must not cut work short.
 */
export function gracefulStop(steps: readonly StopStep[], ports: StopPorts): (signal: string) => void {
  let leaving = false;
  return (signal) => {
    if (leaving) return ports.log(`[stop] ${signal} again: already stopping`);
    leaving = true;
    const limit = ports.giveUpMs ?? GIVE_UP_MS;
    let waitingFor = () => 'the first step';
    const late = setTimeout(() => {
      ports.log(`[stop] leaving by force after ${limit / 1000} s, still waiting for ${waitingFor()}`);
      ports.exit(1);
    }, limit);

    void (async () => {
      for (const { name, run } of steps) {
        waitingFor = name;
        await run();
      }
    })().then(
      () => {
        clearTimeout(late);
        ports.exit(0);
      },
      (error: unknown) => {
        clearTimeout(late);
        ports.log(`[stop] ${waitingFor()} failed: ${error instanceof Error ? error.message : String(error)}`);
        ports.exit(1);
      },
    );
  };
}

/** Whether it ended in time. A failure is an end, and has been reported where it happened. */
export async function endsWithin(work: Promise<unknown>, ms: number): Promise<boolean> {
  let timer: NodeJS.Timeout | undefined;
  const late = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), ms);
  });
  const ended = await Promise.race([work.then(() => true, () => true), late]);
  clearTimeout(timer);
  return ended;
}
