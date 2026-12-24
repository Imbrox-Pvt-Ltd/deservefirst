/**
 * Storefront · tests/support/render-thread-stub.mjs
 * A render thread that does what the job's path says, and nothing else.
 *
 * The pool is tested without a database or a theme: what matters there is what
 * happens when a thread hangs, dies, runs out of memory or only waits.
 * Layer: tests.
 */

import { parentPort, threadId } from 'node:worker_threads';

/** Pages under way here. The pool must never make it two. */
let together = 0;

parentPort.on('message', async (job) => {
  together += 1;
  const most = together;
  parentPort.postMessage({ type: 'entering', template: `sections${job.path}.liquid` });
  if (job.path === '/hang') for (;;);
  if (job.path === '/die') process.exit(3);
  if (job.path === '/fill') {
    const held = [];
    for (;;) held.push(new Array(100_000).fill(Math.random()));
  }
  if (job.path === '/fail') {
    together -= 1;
    parentPort.postMessage({ type: 'failed', name: 'Error', message: 'the database said no' });
    return;
  }
  if (job.path.startsWith('/wait')) await new Promise((done) => setTimeout(done, Number(job.path.slice(5))));
  const headers = { store: job.storeId, together: String(Math.max(most, together)) };
  together -= 1;
  parentPort.postMessage({
    type: 'outcome',
    outcome: { kind: 'done', response: { status: 200, headers, body: String(threadId), cacheKey: null } },
  });
});
// The real one takes a second or so, which is when mistakes in sharing show.
setTimeout(() => parentPort.postMessage({ type: 'ready' }), Number(process.env.STUB_START_MS ?? 0));
