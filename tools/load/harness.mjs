/**
 * tools/load/harness.mjs
 * A measured capacity table, or nothing.
 *
 * This repository's standards reject the "fake affordance" — a thing that looks
 * like it works and does not. A performance target with no measurement behind it
 * is the same defect at the scale of the whole product: §10 names 10,000,000
 * stores and 100,000,000 concurrent users, and until this ran nobody had sent
 * the platform two requests at once on purpose.
 *
 * So this exists to produce evidence, and it is deliberately austere about what
 * it will claim. It reports what it measured, on the machine it measured it on,
 * and it labels every figure it did not measure as inferred. A number that came
 * from a run is worth more than a model, and a small honest table is worth more
 * than a large speculative one.
 *
 * No dependencies, by requirement: `node:http`, `worker_threads` and
 * `perf_hooks` are enough, and a load harness that breaks `pnpm install` has
 * cost the project more than it measured.
 *
 * Usage:
 *   node tools/load/harness.mjs --url http://127.0.0.1:5718 --scenario storefront-product --concurrency 1,8,32
 *   node tools/load/harness.mjs --url http://127.0.0.1:5718 --all --concurrency 1,4,16,64 --duration 10000 --json
 *
 * `--url` (or `DF_LOAD_URL`) is required. A default port would measure whichever
 * API happened to be listening there.
 *
 * A cell whose responses are not the scenario's expected status is not a
 * measurement of that scenario. Preflight catches a dead server before any
 * measuring starts; it cannot catch a limiter that begins refusing after the
 * burst is spent. The table is still printed — the statuses are the evidence —
 * and the process exits 1 so a 15,000 rps row of 429s cannot be copied as
 * capacity.
 *
 * Layer: tools.
 */

import { execFileSync } from 'node:child_process';
import http from 'node:http';
import { cpus, loadavg, totalmem } from 'node:os';
import { Worker } from 'node:worker_threads';
import { fileURLToPath } from 'node:url';
import { SCENARIOS, SCENARIO_NAMES } from './scenarios.mjs';

const WORKER = fileURLToPath(new URL('./worker.mjs', import.meta.url));

function flag(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : fallback;
}

function requiredUrl() {
  const value = flag('url', process.env.DF_LOAD_URL);
  if (!value) {
    console.error('harness: pass --url or set DF_LOAD_URL. This harness does not guess a port.');
    process.exit(2);
  }
  return value;
}

const TARGET_URL = new URL(requiredUrl());
const TARGET = { host: TARGET_URL.hostname, port: Number(TARGET_URL.port || 80) };

const CONCURRENCY = String(flag('concurrency', '1,8,32'))
  .split(',')
  .map((value) => Number(value.trim()))
  .filter((value) => Number.isInteger(value) && value > 0);

const DURATION_MS = Number(flag('duration', 10_000));
const WARMUP_MS = Number(flag('warmup', 2_000));
const TIMEOUT_MS = Number(flag('timeout', 30_000));
const AS_JSON = process.argv.includes('--json');

if (CONCURRENCY.length === 0) {
  console.error('harness: --concurrency must name at least one positive integer.');
  process.exit(2);
}
if (!Number.isFinite(DURATION_MS) || DURATION_MS <= 0) {
  console.error('harness: --duration must be a positive number of milliseconds.');
  process.exit(2);
}
if (!Number.isFinite(WARMUP_MS) || WARMUP_MS < 0) {
  console.error('harness: --warmup must be zero or a positive number of milliseconds.');
  process.exit(2);
}
if (!Number.isFinite(TIMEOUT_MS) || TIMEOUT_MS <= 0) {
  console.error('harness: --timeout must be a positive number of milliseconds.');
  process.exit(2);
}

/**
 * Generator threads.
 *
 * Capped below the core count on purpose. The API, MariaDB, Redis and this
 * harness all run on the same eight cores, and a generator allowed to take all
 * of them would be measuring the contention it created. Four leaves half the
 * machine to the thing under test — which is still not a clean measurement, and
 * the report says so rather than pretending otherwise.
 */
const THREADS = Number(flag('threads', Math.min(4, Math.max(1, cpus().length - 4))));

/** The API's pid, so saturation can be observed rather than guessed. */
const SERVER_PID = flag('pid', process.env.DF_LOAD_API_PID ?? null);

const chosen = process.argv.includes('--all')
  ? SCENARIO_NAMES
  : String(flag('scenario', 'storefront-product'))
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean);

/**
 * Exact percentile from sorted samples, by nearest rank.
 *
 * No interpolation. An interpolated p99 is a number no request actually
 * experienced, and the whole point of this file is that every figure in it
 * happened.
 */
function percentile(sorted, fraction) {
  if (sorted.length === 0) return null;
  const rank = Math.ceil(fraction * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

/** `%cpu` is per-core on Darwin, so 100 means one core fully committed. */
function sampleServer() {
  if (!SERVER_PID) return null;
  try {
    const out = execFileSync('ps', ['-o', '%cpu=,rss=', '-p', String(SERVER_PID)], {
      encoding: 'utf8',
    }).trim();
    const [cpu, rss] = out.split(/\s+/).map(Number);
    return { cpuPercent: cpu, rssMb: Math.round(rss / 1024) };
  } catch {
    return null;
  }
}

function runWorker(scenario, virtualUsers) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER, {
      workerData: {
        scenario,
        target: TARGET,
        virtualUsers,
        warmupMs: WARMUP_MS,
        durationMs: DURATION_MS,
        timeoutMs: TIMEOUT_MS,
      },
    });
    worker.once('message', resolve);
    worker.once('error', reject);
  });
}

/**
 * One cell of the table: this scenario, this concurrency.
 *
 * The virtual users are spread across threads; a concurrency below the thread
 * count uses fewer threads rather than rounding up, so "concurrency 1" is
 * genuinely one request in flight and not four.
 */
async function cell(name, concurrency) {
  const scenario = SCENARIOS[name];
  const threads = Math.min(THREADS, concurrency);
  const per = Math.floor(concurrency / threads);
  const spread = Array.from({ length: threads }, (_, index) =>
    index < concurrency % threads ? per + 1 : per,
  );

  const peak = { cpuPercent: 0, rssMb: 0 };
  /**
   * The machine's 1-minute load average while this cell ran.
   *
   * Recorded because this is a shared laptop and other agents build and test on
   * it. A run taken at load 25 on eight cores is not comparable with one taken
   * at load 3, and a table that does not carry the figure invites exactly that
   * comparison. It is the single most important caveat on every number here.
   */
  const loadAtStart = loadavg()[0];
  let peakLoad = loadAtStart;
  const sampler = setInterval(() => {
    peakLoad = Math.max(peakLoad, loadavg()[0]);
    const reading = sampleServer();
    if (!reading) return;
    peak.cpuPercent = Math.max(peak.cpuPercent, reading.cpuPercent);
    peak.rssMb = Math.max(peak.rssMb, reading.rssMb);
  }, 250);

  const results = await Promise.all(spread.map((users) => runWorker(scenario, users)));
  clearInterval(sampler);

  const merged = new Float64Array(results.reduce((sum, r) => sum + r.count, 0));
  let offset = 0;
  for (const r of results) {
    merged.set(r.samples, offset);
    offset += r.count;
  }
  merged.sort();

  const statuses = new Map();
  const failures = new Map();
  let bytes = 0;
  let measuredMs = 0;
  for (const r of results) {
    bytes += r.bytes;
    measuredMs = Math.max(measuredMs, r.measuredMs);
    for (const [key, value] of r.statuses) statuses.set(key, (statuses.get(key) ?? 0) + value);
    for (const [key, value] of r.failures) failures.set(key, (failures.get(key) ?? 0) + value);
  }

  const total = merged.length;
  const expected = statuses.get(scenario.expect) ?? 0;
  const seconds = measuredMs / 1000;

  return {
    scenario: name,
    label: scenario.label,
    concurrency,
    threads,
    requests: total,
    seconds: Number(seconds.toFixed(2)),
    rps: Number((total / seconds).toFixed(1)),
    p50: round(percentile(merged, 0.5)),
    p95: round(percentile(merged, 0.95)),
    p99: round(percentile(merged, 0.99)),
    max: round(merged[total - 1] ?? null),
    errorRate: total === 0 ? null : Number((((total - expected) / total) * 100).toFixed(2)),
    statuses: Object.fromEntries([...statuses.entries()].map(([k, v]) => [String(k), v])),
    failures: Object.fromEntries(failures.entries()),
    bytesPerRequest: total === 0 ? null : Math.round(bytes / total),
    serverPeak: SERVER_PID ? peak : null,
    /**
     * What else the machine was doing, at the start, at the end, and at worst.
     *
     * Three numbers rather than one because a cell that begins at load 4 and
     * ends at load 30 was measuring two different machines, and the reader
     * needs to be able to see that rather than average it away.
     */
    loadAverage: {
      atStart: Number(loadAtStart.toFixed(2)),
      atEnd: Number(loadavg()[0].toFixed(2)),
      peak: Number(peakLoad.toFixed(2)),
    },
  };
}

function round(value) {
  return value === null || value === undefined ? null : Number(value.toFixed(2));
}

const hardware = {
  cpu: (() => {
    try {
      return execFileSync('sysctl', ['-n', 'machdep.cpu.brand_string'], {
        encoding: 'utf8',
      }).trim();
    } catch {
      return cpus()[0]?.model ?? 'unknown';
    }
  })(),
  cores: cpus().length,
  memoryGb: Math.round(totalmem() / 1024 ** 3),
  node: process.version,
  platform: `${process.platform} ${process.arch}`,
};

/**
 * A scenario that cannot run is reported, not skipped.
 *
 * `browser-sweep.mjs` in the next directory over established the rule: a
 * skipped check that says so is honest, one that quietly passes is not. The
 * same applies to a row of a capacity table.
 */
const unrunnable = [];
const runnable = [];
for (const name of chosen) {
  if (!SCENARIOS[name]) {
    console.error(`unknown scenario "${name}" — one of: ${SCENARIO_NAMES.join(', ')}`);
    process.exit(2);
  }
  if (SCENARIOS[name].requires) unrunnable.push({ scenario: name, reason: SCENARIOS[name].requires });
  else runnable.push(name);
}

/**
 * One request per scenario before any measuring starts.
 *
 * Learned the hard way: the API died mid-campaign and the harness dutifully
 * recorded 9,109 `ECONNREFUSED` in one second as a p99 of 0.88 ms at 9,107 rps.
 * Every one of those is a real measurement of a real event, and the error column
 * said 100% — but a table whose fastest row is the server being dead is exactly
 * the kind of number this file exists to refuse to print. So the run stops here
 * instead, and says which scenario and what came back.
 */
async function preflight(name) {
  const scenario = SCENARIOS[name];
  const headers = { ...scenario.headers };
  if (scenario.host) headers.host = scenario.host;

  /**
   * `node:http`, not `fetch`, and the difference is the whole scenario.
   *
   * `host` is a forbidden header name for `fetch`: undici drops it silently, so
   * every storefront request went to `127.0.0.1`, resolved to no store, and
   * came back as the branded "store not available" 404. A preflight written
   * with `fetch` would therefore declare the storefront broken on a platform
   * that was serving it correctly — a false alarm is as damaging to evidence as
   * a false pass.
   */
  const { status, bytes } = await new Promise((resolve, reject) => {
    const request = http.request(
      {
        host: TARGET.host,
        port: TARGET.port,
        path: scenario.path,
        method: scenario.method,
        headers,
      },
      (response) => {
        let size = 0;
        response.on('data', (chunk) => {
          size += chunk.length;
        });
        response.on('end', () => resolve({ status: response.statusCode, bytes: size }));
      },
    );
    request.on('error', reject);
    request.end();
  });

  if (status !== scenario.expect) {
    throw new Error(
      `preflight failed — ${name} returned ${status}, expected ${scenario.expect}. ` +
        'Nothing was measured.',
    );
  }
  return bytes;
}

for (const name of runnable) {
  try {
    await preflight(name);
  } catch (error) {
    console.error(`\n${error.message}`);
    process.exit(1);
  }
}

const rows = [];
for (const name of runnable) {
  for (const concurrency of CONCURRENCY) {
    if (!AS_JSON) process.stderr.write(`  ${name} @ ${concurrency} … `);
    const row = await cell(name, concurrency);
    rows.push(row);
    if (!AS_JSON) process.stderr.write(`${row.rps} rps, p99 ${row.p99} ms\n`);
  }
}

const report = {
  measuredAt: new Date().toISOString(),
  target: TARGET_URL.origin,
  hardware,
  settings: {
    durationMs: DURATION_MS,
    warmupMs: WARMUP_MS,
    generatorThreads: THREADS,
    sharedMachine: 'API, MariaDB, Redis and the load generator all run on this one laptop.',
  },
  rows,
  notMeasured: unrunnable,
};

if (AS_JSON) {
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
} else {
  console.log(`\n${hardware.cpu} · ${hardware.cores} cores · ${hardware.memoryGb} GB · node ${hardware.node}`);
  console.log(`target ${TARGET_URL.origin} · ${DURATION_MS / 1000}s per cell after ${WARMUP_MS / 1000}s warm-up\n`);
  const head = ['scenario', 'conc', 'rps', 'p50', 'p95', 'p99', 'max', 'err%', 'bytes', 'cpu%', 'load'];
  console.log(head.map((h, i) => (i === 0 ? h.padEnd(20) : h.padStart(8))).join(''));
  for (const row of rows) {
    console.log(
      [
        row.scenario.padEnd(20),
        String(row.concurrency).padStart(8),
        String(row.rps).padStart(8),
        String(row.p50).padStart(8),
        String(row.p95).padStart(8),
        String(row.p99).padStart(8),
        String(row.max).padStart(8),
        String(row.errorRate).padStart(8),
        String(row.bytesPerRequest).padStart(8),
        String(row.serverPeak?.cpuPercent ?? '—').padStart(8),
        String(row.loadAverage.peak).padStart(8),
      ].join(''),
    );
  }
  for (const entry of unrunnable) console.log(`\nnot measured — ${entry.scenario}: ${entry.reason}`);
}

/**
 * Preflight asked once. The measured cells are the rest of the story.
 *
 * A closed-loop generator against this API burns the per-address burst in
 * milliseconds and then records the 429 path: thousands of requests per second,
 * sub-millisecond percentiles, and an error column that already says 99%. The
 * error column is honest. Exiting 0 after printing it is not — a reader, a
 * script, or a later table copies the rps and leaves the errors behind.
 */
const spoiled = rows.filter(
  (row) => row.requests === 0 || row.errorRate === null || row.errorRate > 0,
);
if (spoiled.length > 0) {
  console.error(
    `\nharness: ${spoiled.length} cell${spoiled.length === 1 ? '' : 's'} did not return the expected status.`,
  );
  console.error(
    'A capacity figure that includes refused or failed requests is not a measurement of the scenario.',
  );
  for (const row of spoiled) {
    console.error(
      `  ${row.scenario} @ ${row.concurrency}: ${row.requests} requests, ${row.errorRate}% errors, statuses ${JSON.stringify(row.statuses)}`,
    );
  }
  process.exit(1);
}
