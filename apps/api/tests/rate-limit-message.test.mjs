/**
 * API · tests/rate-limit-message.test.mjs
 * A refusal tells the caller when to come back, and nothing about the bucket.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MemoryTokenBucketStore, RateLimiter } from '../dist/core/rate-limit/rate-limiter.js';

test('the message says when to try again and never names the session or address', async () => {
  const limiter = new RateLimiter(new MemoryTokenBucketStore(), () => 0);
  const spec = { capacity: 1, refillPerSecond: 0.5 };
  await limiter.enforce('admin:session:ec0fbb17', spec);
  await assert.rejects(limiter.enforce('admin:session:ec0fbb17', spec), (error) => {
    assert.equal(error.message, 'Too many requests. Try again in 2s.');
    assert.equal(error.status, 429);
    assert.equal(error.scope, 'admin:session:ec0fbb17', 'still there for a log');
    return true;
  });
});
