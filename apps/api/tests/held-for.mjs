/**
 * apps/api · tests/held-for.mjs
 * Loaded into a server under test, to say how long it stood still.
 *
 *   NODE_OPTIONS="--import=<this file>" HELD_FOR_PORT=<port>
 *
 * A second, tiny server inside the same process answers with the longest time,
 * in milliseconds, that nothing else could run since it was last asked. From
 * outside, a slow answer and a server that is held look the same.
 * Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import { isMainThread } from 'node:worker_threads';

const port = Number(process.env.HELD_FOR_PORT);
if (isMainThread && port && /main\.js$|next-server|[\\/]next$/.test(process.argv[1] ?? '')) {
  const delay = monitorEventLoopDelay({ resolution: 2 });
  delay.enable();
  // How often somebody may ask is another matter, and would hide the answer.
  if (process.env.HELD_FOR_NO_LIMITS) {
    const { RateLimiter } = createRequire(process.argv[1])('./core/rate-limit/rate-limiter.js');
    RateLimiter.prototype.check = async (_key, spec) => ({ allowed: true, remaining: spec.capacity, retryAfterSeconds: 0, limit: spec.capacity });
  }
  createServer((request, response) => {
    // One more turn, so a hold that has only just ended is counted.
    setTimeout(() => {
      response.end(String(delay.max / 1e6));
      delay.reset();
    }, 5);
  }).listen(port, '127.0.0.1').on('error', () => {}).unref();
}
