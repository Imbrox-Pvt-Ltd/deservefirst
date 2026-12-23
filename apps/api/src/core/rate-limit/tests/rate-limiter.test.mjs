/**
 * Core · rate-limit/tests/rate-limiter.test.mjs
 * The limiter, and the two properties that make an auth limit usable.
 *
 * `rateLimitBuckets` declared five ceilings — two of them under the comment
 * "Auth is deliberately tight — credential stuffing (§4.6)" — and the constant
 * had exactly two occurrences in the tree: its own declaration and the
 * generated `.d.ts`. Sixty consecutive failed logins for one account from one
 * address returned sixty 401s and never a 429. These pin the mechanism that
 * closed it, because the gap was never that the numbers were wrong.
 *
 * `refund` exists for the reason stated in its own doc: a limit on ATTEMPTS has
 * to be charged before the attempt, or the password hash is paid for anyway —
 * and a charge that is never given back is a limit on SIGN-INS, which is what
 * it was until the auth journey's sixteen legitimate logins became eight 429s.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MemoryTokenBucketStore,
  RateLimiter,
  RateLimitedError,
  rateLimitBuckets,
  // Built output, as every other core test in this tree does: RateLimitedError
  // uses a TypeScript parameter property, which strip-only mode cannot parse.
} from '../../../../dist/core/rate-limit/rate-limiter.js';

const AUTH = rateLimitBuckets.authPerIp;
const at = (ms) => () => ms;

test('the declared auth bucket refuses the attempt after its capacity', async () => {
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  for (let i = 0; i < AUTH.capacity; i += 1) {
    await limiter.enforce('auth:ip:1.2.3.4', AUTH);
  }
  await assert.rejects(
    () => limiter.enforce('auth:ip:1.2.3.4', AUTH),
    (error) => error instanceof RateLimitedError && error.status === 429,
    `attempt ${AUTH.capacity + 1} must be refused — this is the whole of B82-041`,
  );
});

test('a refunded attempt costs nothing, so a limit on guesses is not a limit on sign-ins', async () => {
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  // Twice the capacity, every one of them refunded — a person signing in over
  // and over, which must never be throttled.
  for (let i = 0; i < AUTH.capacity * 2; i += 1) {
    await limiter.enforce('auth:ip:5.6.7.8', AUTH);
    await limiter.refund('auth:ip:5.6.7.8', AUTH);
  }
  const after = await limiter.check('auth:ip:5.6.7.8', AUTH);
  assert.equal(after.allowed, true);
  assert.equal(after.remaining, AUTH.capacity - 1, 'the bucket should still be full');
});

/**
 * The next two assert invariants I could NOT falsify, and the reason is worth
 * recording rather than hiding behind five green ticks.
 *
 * `consume` recomputes `refilled` as `Math.min(spec.capacity, …)` on every
 * read, so it re-clamps whatever is stored. Removing the cap inside `refund`
 * leaves one extra token in the map that `consume` then refuses to see, and
 * removing the unknown-key guard writes a bucket that `consume` would have
 * defaulted to anyway. Both guards are belt-and-braces over a clamp that
 * already holds — so these two tests pass with the guards removed, which means
 * they do not test them.
 *
 * Kept anyway, as the invariant in writing: they would catch a future change
 * that moved the clamp out of `consume`, which is where the protection actually
 * lives. Said plainly so nobody counts them as proof they are not.
 */
test('a refund cannot invent capacity above the ceiling', async () => {
  const store = new MemoryTokenBucketStore();
  const limiter = new RateLimiter(store, at(0));
  await limiter.enforce('auth:ip:9.9.9.9', AUTH);
  for (let i = 0; i < 50; i += 1) await limiter.refund('auth:ip:9.9.9.9', AUTH);

  // Spend the whole capacity; the 50 extra refunds must not have bought a
  // single token beyond it.
  for (let i = 0; i < AUTH.capacity; i += 1) {
    await limiter.enforce('auth:ip:9.9.9.9', AUTH);
  }
  await assert.rejects(() => limiter.enforce('auth:ip:9.9.9.9', AUTH), RateLimitedError);
});

test('a refund for a key that never spent anything does nothing', async () => {
  // Invariant only — see the note above. `consume` defaults an unseen key to
  // capacity, so this holds with or without the guard in `refund`.
  const store = new MemoryTokenBucketStore();
  await store.refund('auth:ip:never-seen', AUTH, 1, 0);
  const decision = await store.consume('auth:ip:never-seen', AUTH, AUTH.capacity + 1, 0);
  assert.equal(decision.allowed, false, 'an unseen key must start at capacity, not above it');
});

test('the limit is a throttle, not a lockout — it refills', async () => {
  let clock = 0;
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), () => clock);
  for (let i = 0; i < AUTH.capacity; i += 1) await limiter.enforce('auth:ip:throttle', AUTH);
  await assert.rejects(() => limiter.enforce('auth:ip:throttle', AUTH), RateLimitedError);

  // One token back at the declared refill rate, and the next attempt is served.
  clock += Math.ceil(1000 / AUTH.refillPerSecond);
  const recovered = await limiter.enforce('auth:ip:throttle', AUTH);
  assert.equal(recovered.allowed, true);
});

test('the declared per-account bucket refuses the guess after its capacity', async () => {
  const spec = rateLimitBuckets.authPerAccount;
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  for (let i = 0; i < spec.capacity; i += 1) {
    await limiter.enforce('auth:account:pair', spec);
  }
  await assert.rejects(
    () => limiter.enforce('auth:account:pair', spec),
    (error) => error instanceof RateLimitedError && error.status === 429,
    `guess ${spec.capacity + 1} must be refused — this is the per-account half of B82-042`,
  );
});

test('the declared admin API bucket refuses the request after its capacity', async () => {
  const spec = rateLimitBuckets.adminApi;
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  for (let i = 0; i < spec.capacity; i += 1) {
    await limiter.enforce('admin:session:one', spec);
  }
  await assert.rejects(() => limiter.enforce('admin:session:one', spec), RateLimitedError);
});

test('the declared storefront bucket refuses the request after its capacity', async () => {
  const spec = rateLimitBuckets.storefrontApi;
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  for (let i = 0; i < spec.capacity; i += 1) {
    await limiter.enforce('storefront:ip:1.2.3.4', spec);
  }
  await assert.rejects(() => limiter.enforce('storefront:ip:1.2.3.4', spec), RateLimitedError);
});

test('GraphQL cost is charged as cost, not as one request', async () => {
  /**
   * The property a request counter cannot have. Capacity 1000: one query of
   * cost 600 leaves room for another of 400, and a second of 600 is refused.
   * If `enforceQueryCost` ignored the cost and charged 1, both would pass.
   */
  const spec = rateLimitBuckets.graphqlCost;
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  const storeId = 'store-cost';
  await limiter.enforceQueryCost(storeId, spec, 600);
  await limiter.enforceQueryCost(storeId, spec, 400);
  await assert.rejects(
    () => limiter.enforceQueryCost(storeId, spec, 1),
    RateLimitedError,
    'the budget is spent by cost, so a further query of any size is refused',
  );
});

test('a deep GraphQL query exhausts the budget faster than a shallow one', async () => {
  const spec = { refillPerSecond: 0, capacity: 20 };
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), at(0));
  // Two shallow queries of cost 5 leave room; one deep query of cost 21 does not.
  await limiter.enforceQueryCost('store-depth', spec, 5);
  await limiter.enforceQueryCost('store-depth', spec, 5);
  await assert.rejects(() => limiter.enforceQueryCost('store-depth', spec, 21), RateLimitedError);
});
