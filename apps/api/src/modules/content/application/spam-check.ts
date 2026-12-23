/**
 * Content · application/spam-check.ts
 * Asking whether a comment is spam, and never waiting long for the answer.
 *
 * **A known difference from the reference.** There, a comment waits in a
 * "pending" state while a remote check runs. Ours is local and runs before the
 * comment is stored, so there is no such state and nothing to poll. A provider
 * added later is another `SpamCheckPort` and gets the same time limit; one that
 * sends visitor data elsewhere is a decision for the merchant, not a default.
 *
 * A check that fails or is late is no verdict, and the blog's own policy
 * applies. A comment is never refused or deleted by any of this.
 * Layer: application.
 */

import { isDistinctive, scoreComment, type SpamVerdict } from '../domain/spam-score';

export interface SpamCheckInput {
  readonly postId: string;
  readonly authorName: string;
  readonly body: string;
  readonly ipHash: string | null;
  readonly trapped: boolean;
  readonly elapsedMs: number | null;
  readonly at: Date;
}

export interface SpamCheckPort {
  check(input: SpamCheckInput): Promise<SpamVerdict>;
}

/** What earlier comments in this store say about a new one. */
export interface SpamHistoryPort {
  otherPostsWithText(body: string, postId: string, since: Date): Promise<number>;
  /** Marked by a person. The check's own verdicts must not feed themselves. */
  spamMarkedByStaff(ipHash: string, since: Date): Promise<number>;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const REPEAT_WINDOW_MS = 7 * DAY_MS;
const SENDER_WINDOW_MS = 30 * DAY_MS;
const HISTORY_LIMIT_MS = 300;
/** Longer than the history's, so slow history never costs the whole verdict. */
const CHECK_LIMIT_MS = 500;

export class LocalSpamCheck implements SpamCheckPort {
  constructor(
    private readonly history: SpamHistoryPort,
    private readonly historyLimitMs = HISTORY_LIMIT_MS,
  ) {}

  async check(input: SpamCheckInput): Promise<SpamVerdict> {
    const since = (window: number) => new Date(input.at.getTime() - window);
    // Without the history the comment is still judged on what it says.
    const [otherPostsWithText, spamFromSender] = (await within(
      Promise.all([
        isDistinctive(input.body)
          ? this.history.otherPostsWithText(input.body, input.postId, since(REPEAT_WINDOW_MS))
          : 0,
        input.ipHash ? this.history.spamMarkedByStaff(input.ipHash, since(SENDER_WINDOW_MS)) : 0,
      ]),
      this.historyLimitMs,
    )) ?? [0, 0];
    return scoreComment({
      authorName: input.authorName,
      body: input.body,
      trapped: input.trapped,
      elapsedMs: input.elapsedMs,
      otherPostsWithText,
      spamFromSender,
    });
  }
}

/** The verdict, or null when the checker failed or ran out of time. */
export function checkWithin(
  checker: SpamCheckPort,
  input: SpamCheckInput,
  limitMs = CHECK_LIMIT_MS,
): Promise<SpamVerdict | null> {
  return within(checker.check(input), limitMs);
}

async function within<T>(work: Promise<T>, limitMs: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      work,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`no answer in ${limitMs} ms`)), limitMs);
      }),
    ]);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('[content] part of the spam check did not run', error);
    return null;
  } finally {
    clearTimeout(timer);
  }
}
