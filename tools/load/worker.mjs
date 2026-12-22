/**
 * tools/load/worker.mjs
 * One thread's share of the virtual users, and the only place a request is timed.
 *
 * Runs in a `worker_threads` Worker because a load generator that shares an
 * event loop with the aggregation, the reporting and the progress output starts
 * measuring itself. Above a few hundred requests per second the generator's own
 * scheduling delay is indistinguishable from the server's latency, and the
 * resulting table is a portrait of the harness.
 *
 * `node:http` rather than `fetch`: `fetch` is built on a connection pool this
 * process does not own and cannot inspect, so a queue inside the client would be
 * reported as server latency. An explicit `http.Agent` with `keepAlive` and an
 * unbounded socket count makes the client's queueing behaviour a decision in
 * this file rather than a default somewhere else.
 *
 * Layer: tools.
 */

import http from 'node:http';
import { performance } from 'node:perf_hooks';
import { parentPort, workerData } from 'node:worker_threads';

const { scenario, target, virtualUsers, warmupMs, durationMs, timeoutMs } = workerData;

/**
 * One agent per worker, shared by that worker's virtual users.
 *
 * `maxSockets: Infinity` so the client never becomes the bottleneck silently.
 * If the kernel or the server refuses the connection the request FAILS and is
 * counted as an error — which is information. A client-side queue would have
 * hidden the same condition inside a latency figure.
 */
const agent = new http.Agent({
  keepAlive: true,
  keepAliveMsecs: 1000,
  maxSockets: Infinity,
  maxFreeSockets: Infinity,
});

/**
 * Latency samples in milliseconds, grown geometrically.
 *
 * A typed array rather than a plain array: at 50k samples the difference is
 * measurable in the generator's own GC pauses, and those pauses land in the
 * numbers.
 */
let samples = new Float64Array(4096);
let count = 0;

/** Status code → how many times it came back. Errors are keyed by their code. */
const statuses = new Map();
const failures = new Map();
let bytes = 0;

/**
 * Whether this thread is in its measured phase.
 *
 * One flag, read by the sampler and by the byte counter, so the two cannot
 * disagree about which requests are part of the result.
 */
const counting = { on: false };

function record(ms, status) {
  if (count === samples.length) {
    const grown = new Float64Array(samples.length * 2);
    grown.set(samples);
    samples = grown;
  }
  samples[count++] = ms;
  statuses.set(status, (statuses.get(status) ?? 0) + 1);
}

/**
 * One request, timed from before the socket is asked for to after the last byte
 * of the body has arrived.
 *
 * Including the body deliberately. A 133 KB storefront page whose headers
 * arrive in 2 ms has not been served in 2 ms, and a shopper does not see a
 * header. Measuring to first byte would make every page on this platform look
 * identical, because every one of them streams.
 */
function once() {
  return new Promise((resolve) => {
    const started = performance.now();
    const headers = { ...scenario.headers, connection: 'keep-alive' };
    if (scenario.host) headers.host = scenario.host;

    const request = http.request(
      {
        host: target.host,
        port: target.port,
        path: scenario.path,
        method: scenario.method,
        headers,
        agent,
      },
      (response) => {
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
        });
        response.on('end', () => {
          // Warm-up bytes are not counted, for the same reason warm-up latency
          // is not: dividing a warm-up-inclusive byte total by a measured-only
          // request count reported a 133 KB product page as 182 KB.
          if (counting.on) bytes += size;
          resolve({ ms: performance.now() - started, status: response.statusCode });
        });
        response.on('error', (error) => {
          resolve({ ms: performance.now() - started, status: null, error: error.code ?? 'stream' });
        });
      },
    );

    request.setTimeout(timeoutMs, () => {
      request.destroy(new Error('timeout'));
    });

    request.on('error', (error) => {
      resolve({
        ms: performance.now() - started,
        status: null,
        error: error.code ?? (error.message === 'timeout' ? 'ETIMEDOUT' : 'ERR'),
      });
    });

    request.end();
  });
}

/**
 * A closed-loop virtual user: one request in flight at a time, the next sent the
 * instant the last finishes.
 *
 * Closed-loop rather than a fixed arrival rate, because the question this
 * harness answers is "how much can it serve", not "what happens at rate X". An
 * open-loop generator against a saturated server queues requests on the client
 * and reports a latency that is mostly its own backlog.
 */
async function user(deadline, counting) {
  while (performance.now() < deadline) {
    const result = await once();
    if (!counting.on) continue;
    if (result.error) {
      failures.set(result.error, (failures.get(result.error) ?? 0) + 1);
      record(result.ms, result.error);
    } else {
      record(result.ms, result.status);
    }
  }
}

const start = performance.now();

// Warm-up runs the identical loop with recording off: the first requests pay for
// the theme's file reads, the connection pool and V8's first look at the render
// path, and folding those into the table would describe a server nobody meets.
await Promise.all(
  Array.from({ length: virtualUsers }, () => user(start + warmupMs, counting)),
);

counting.on = true;
const measuredFrom = performance.now();
await Promise.all(
  Array.from({ length: virtualUsers }, () => user(measuredFrom + durationMs, counting)),
);
const measuredMs = performance.now() - measuredFrom;

agent.destroy();

parentPort.postMessage({
  samples: samples.slice(0, count),
  count,
  measuredMs,
  bytes,
  statuses: [...statuses.entries()],
  failures: [...failures.entries()],
});
