/**
 * Core · rate-limit/rate-limiter.ts
 * Central token-bucket limiter, per store and per plan (§5.5, §6). Enforcement
 * happens in real time — we never rely on a human reacting to an alert to stop
 * abuse (§29.1). Alerting sits on top for awareness.
 * Layer: core.
 */

import type { StoreId } from '@deservefirst/contracts';

export interface BucketSpec {
  /** Sustained rate. */
  readonly refillPerSecond: number;
  /** Burst allowance. */
  readonly capacity: number;
}

export interface RateLimitDecision {
  readonly allowed: boolean;
  readonly remaining: number;
  readonly retryAfterSeconds: number;
  readonly limit: number;
}

export interface TokenBucketStore {
  /**
   * Atomically consumes `cost` tokens if available. Must be atomic — a
   * read-then-write limiter lets concurrent requests both pass a limit that had
   * room for one.
   */
  consume(key: string, spec: BucketSpec, cost: number, now: number): Promise<RateLimitDecision>;

  /**
   * Returns tokens a caller turned out not to owe, never above capacity.
   *
   * Needed because a limit on ATTEMPTS has to be charged before the attempt —
   * refusing afterwards still pays for the password hash, which is the cost an
   * attacker is trying to spend. Charging first and giving it back on success
   * is what lets one bucket say "ten guesses" without also saying "ten
   * sign-ins": a person logging in repeatedly spends nothing.
   *
   * There is no peek instead, deliberately. `consume` with `cost: 0` always
   * allows — a bucket at zero still has `0 >= 0` — so a peek cannot refuse, and
   * a limiter whose check cannot refuse is the shape this repo keeps finding.
   */
  refund(key: string, spec: BucketSpec, cost: number, now: number): Promise<void>;
}

export class MemoryTokenBucketStore implements TokenBucketStore {
  private readonly buckets = new Map<string, { tokens: number; updatedAt: number }>();

  async refund(key: string, spec: BucketSpec, cost: number, now: number): Promise<void> {
    const existing = this.buckets.get(key);
    // Nothing recorded means nothing was spent; inventing a full bucket here
    // would hand capacity to a key that never consumed.
    if (!existing) return;
    const elapsedSeconds = Math.max(0, (now - existing.updatedAt) / 1000);
    const refilled = Math.min(spec.capacity, existing.tokens + elapsedSeconds * spec.refillPerSecond);
    this.buckets.set(key, {
      tokens: Math.min(spec.capacity, refilled + cost),
      updatedAt: now,
    });
  }

  async consume(
    key: string,
    spec: BucketSpec,
    cost: number,
    now: number,
  ): Promise<RateLimitDecision> {
    const existing = this.buckets.get(key) ?? { tokens: spec.capacity, updatedAt: now };
    const elapsedSeconds = Math.max(0, (now - existing.updatedAt) / 1000);
    const refilled = Math.min(spec.capacity, existing.tokens + elapsedSeconds * spec.refillPerSecond);

    if (refilled < cost) {
      this.buckets.set(key, { tokens: refilled, updatedAt: now });
      const deficit = cost - refilled;
      return {
        allowed: false,
        remaining: Math.floor(refilled),
        retryAfterSeconds: Math.ceil(deficit / spec.refillPerSecond),
        limit: spec.capacity,
      };
    }

    const remaining = refilled - cost;
    this.buckets.set(key, { tokens: remaining, updatedAt: now });
    return {
      allowed: true,
      remaining: Math.floor(remaining),
      retryAfterSeconds: 0,
      limit: spec.capacity,
    };
  }
}

export class RateLimitedError extends Error {
  readonly status = 429;
  constructor(
    readonly scope: string,
    readonly decision: RateLimitDecision,
  ) {
    // Read by whoever was refused, so never the scope: it names a session or an address.
    super(`Too many requests. Try again in ${decision.retryAfterSeconds}s.`);
    this.name = 'RateLimitedError';
  }
}

export class RateLimiter {
  constructor(
    private readonly store: TokenBucketStore,
    private readonly now: () => number = () => Date.now(),
  ) {}

  async check(key: string, spec: BucketSpec, cost = 1): Promise<RateLimitDecision> {
    return this.store.consume(key, spec, cost, this.now());
  }

  /** Gives back tokens an attempt turned out not to owe. See `TokenBucketStore.refund`. */
  async refund(key: string, spec: BucketSpec, cost = 1): Promise<void> {
    await this.store.refund(key, spec, cost, this.now());
  }

  async enforce(key: string, spec: BucketSpec, cost = 1): Promise<RateLimitDecision> {
    const decision = await this.check(key, spec, cost);
    if (!decision.allowed) {
      throw new RateLimitedError(key, decision);
    }
    return decision;
  }

  /**
   * GraphQL is limited by query *cost*, not request count (§23.2, §30.5) — one
   * deep query can be worth a thousand shallow ones, and per-second limits
   * cannot see the difference.
   *
   * The cost itself is `queryCost` in `query-cost.ts`: computed from the
   * document, before anything that looks like execution. `main.ts` charges it
   * on `POST /<version>/graphql`. There is still no schema and no executor —
   * that transport is a later pass — but the ceiling is in force on the path
   * that transport will occupy, and a deep query spends more of it than a
   * shallow one. A limiter wired to a constant 1 would have been the request
   * counter this comment used to refuse.
   */
  async enforceQueryCost(storeId: StoreId, spec: BucketSpec, cost: number): Promise<RateLimitDecision> {
    return this.enforce(`store:${storeId}:graphql`, spec, cost);
  }
}

/**
 * Bucket shapes by scope. Auth is deliberately tight — credential stuffing (§4.6).
 *
 * WHAT READS EACH ONE, because this constant spent its whole life declaring
 * five ceilings that enforced nothing and the only honest way to keep that from
 * happening again is to write the caller down beside the number.
 *
 * - `authPerIp` — `main.ts`, the login route. Charged before the attempt and
 *   refunded on a success or a step forward, so it limits guesses rather than
 *   sign-ins.
 * - `authPerAccount` — `main.ts`, the login route, charged only when a password
 *   is presented. Keyed on (normalised email, source address), NOT on email
 *   alone: a bucket named by an attacker-supplied identifier is a lockout of
 *   that account from every address, which is worse than the stuffing it
 *   prevents. Pairing with the address keeps per-account cover against one
 *   client without letting a stranger spend a victim's budget. Charged before
 *   the attempt and refunded on a success or a step forward, same as
 *   `authPerIp`.
 * - `passwordAgain` — `main.ts`, turning two-step off, making new recovery codes
 *   and changing the password. Per person: only a session of theirs reaches it.
 *   Charged before the password is checked and refunded when it was right,
 *   except for a changed password: each sends a letter.
 * - `adminApi` — `main.ts`, an `onRequest` hook over `/<version>/`, keyed per
 *   token, else per session, else per source address.
 * - `storefrontApi` — `main.ts`, the storefront dispatch hook, keyed per source
 *   address. NOT per store: the hostname selects the store and the hostname is
 *   the caller's to choose, so a per-store key would be the account-only trap
 *   in a second costume.
 * - `storefrontSearch` — a public search, charged after `storefrontApi` and
 *   keyed the same way. A search reads the text of every post, so it costs
 *   some hundred ordinary pages on a large blog. Thirty in a burst, then five
 *   a second: more than anybody types.
 * - `storefrontComment` — the storefront's comment form, keyed per store and
 *   source address. Six in a burst, then one every thirty seconds.
 * - `storefrontSubmission` — contact messages and quote requests, keyed and
 *   sized the same way. Separate, so commenting never uses up a quote.
 * - `storefrontPassword` — a private store's password form, keyed per store and
 *   source address. Given back on the right password, so it counts guesses.
 * - `largeBody` — `main.ts`, a file or another large body, keyed per account.
 *   One drop in the file library may be 200 files; the screen waits by itself.
 * - `mailPerRecipient` — reset, confirmation and invitation mails, each keyed
 *   per address written to, whoever asks. Four in a burst, then one in half an
 *   hour. A stranger can use it up, and the links already sent keep working.
 * - `contactMail` — the emails about contact messages, `noticeRoom` in the
 *   composition root. Keyed per store, one for a message whoever gets it, and
 *   per address across all stores. Ten in a burst, then one every six minutes.
 * - `contactSummary` — the notice that says there are more, keyed per store and
 *   address. `mailPerRecipient` limits it again across all stores.
 * - `partnerRequest` — a partner asking a store for access, charged twice: to
 *   the person who asks, and to the store that is asked, so that one person
 *   with many partner accounts, or many people at once, cannot flood it. Given
 *   back when nothing was written.
 * - `graphqlCost` — `main.ts`, `POST /<version>/graphql`, charged by
 *   `queryCost` of the document rather than by the request. See
 *   `enforceQueryCost` above.
 */
export const rateLimitBuckets = {
  authPerIp: { refillPerSecond: 0.2, capacity: 10 } satisfies BucketSpec,
  authPerAccount: { refillPerSecond: 0.1, capacity: 5 } satisfies BucketSpec,
  passwordAgain: { refillPerSecond: 1 / 300, capacity: 5 } satisfies BucketSpec,
  adminApi: { refillPerSecond: 20, capacity: 100 } satisfies BucketSpec,
  storefrontApi: { refillPerSecond: 100, capacity: 500 } satisfies BucketSpec,
  storefrontSearch: { refillPerSecond: 5, capacity: 30 } satisfies BucketSpec,
  storefrontSubmission: { refillPerSecond: 1 / 30, capacity: 6 } satisfies BucketSpec,
  storefrontComment: { refillPerSecond: 1 / 30, capacity: 6 } satisfies BucketSpec,
  storefrontPassword: { refillPerSecond: 1 / 30, capacity: 8 } satisfies BucketSpec,
  largeBody: { refillPerSecond: 2, capacity: 120 } satisfies BucketSpec,
  mailPerRecipient: { refillPerSecond: 1 / 1800, capacity: 4 } satisfies BucketSpec,
  contactMail: { refillPerSecond: 10 / 3600, capacity: 10 } satisfies BucketSpec,
  contactSummary: { refillPerSecond: 1 / 3600, capacity: 1 } satisfies BucketSpec,
  partnerRequest: { refillPerSecond: 1 / 3600, capacity: 20 } satisfies BucketSpec,
  graphqlCost: { refillPerSecond: 50, capacity: 1000 } satisfies BucketSpec,
} as const;
