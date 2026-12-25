/**
 * apps/api · tests/own-api.mjs
 * An API that belongs to one suite: its own process, port and schema.
 *
 * For the suites that change what everybody sees, such as a module's release
 * or a store's suspension. On a shared stack whichever suite was relying on
 * the thing they changed failed, a different one each run.
 *
 * The API as it is deployed, not the composition root: `main` is half of the
 * wiring. Not a `*.test.mjs` file, so the runner does not collect it.
 * Layer: tests.
 */

import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { join } from 'node:path';

import { ROOT, apiBaseUrl, worktreeDatabase } from './stack.mjs';

/** Naming a stack is still how somebody says they want the live suites. */
export const OWN_API_WANTED = apiBaseUrl() !== null && Boolean(process.env.DATABASE_URL);
export const OWN_API_NEEDS = 'API_TEST_URL and DATABASE_URL';
/**
 * How long `startOwnApi` may take, for whoever has a time limit around it. It
 * makes 228 tables: seconds alone, minutes while other suites make theirs.
 */
export const PREPARING_MS = 600_000;

/** Asked on the API's own address: on macOS a port held there still looks free on all addresses together. */
const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

/** Seeded and answering, or a throw that carries what the process said. */
export async function startOwnApi(suffix, extra = {}) {
  const database = await worktreeDatabase(suffix);
  // Every run, not only the first: this schema outlives the branch it was made
  // on, and an API missing a column fails in a way that looks like a defect.
  const { dbSync } = await import(join(ROOT, 'tools/platform-cli/src/db-sync.mjs'));
  // `seed` below records the release states an older copy does not have.
  await dbSync(ROOT, { url: database, seededNext: true });
  const { seed } = await import(join(ROOT, 'tools/platform-cli/src/seed.mjs'));
  await seed(ROOT, { url: database });
  return runApi(database, extra);
}

/**
 * The process alone, on a database that is ready.
 *
 * Another process can take the port before the API does, and may answer there
 * as an API of its own. So an answer proves nothing until our own child has said
 * that it holds the port, and a port that was taken is given up for another.
 */
export async function runApi(database, extra = {}, firstPort = null) {
  for (let tries = 1; ; tries += 1) {
    const port = (tries === 1 && firstPort) || (await freePort());
    const { api, taken } = await runOn(port, database, extra);
    if (api) return api;
    if (tries === 5) throw new Error(`The API found no free port:\n${taken}`);
  }
}

async function runOn(port, database, extra) {
  const url = `http://127.0.0.1:${port}`;
  let output = '';
  const api = spawn(process.execPath, [join(ROOT, 'apps/api/dist/main.js')], {
    cwd: ROOT,
    env: {
      ...process.env,
      // Said, because saying nothing means production.
      NODE_ENV: 'development',
      DATABASE_URL: database,
      API_PORT: String(port),
      API_URL: url,
      DF_STOREFRONT_PORT: String(port),
      // A transaction that asks for a second connection fails here, and not first under load.
      DF_SECOND_CONNECTION: 'refuse',
      ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [api.stdout, api.stderr]) {
    stream.on('data', (chunk) => { output = `${output}${chunk}`.slice(-4000); });
  }
  // Whatever ends the suite takes the API with it, and an API alone does not
  // keep a suite going. A preparation that is over its time limit goes on in
  // the background: its API came up after the suite had cleaned up, nobody
  // stopped it, and the file stood still for good.
  process.once('exit', () => api.kill('SIGKILL'));
  for (const held of [api, api.stdout, api.stderr]) held.unref();

  let listening = false;
  let ready = false;
  api.stdout.on('data', () => { listening ||= output.includes(`API listening on 127.0.0.1:${port} `); });
  // Nobody told it to stop, and its port is free for a stranger: no later answer would be about this code.
  api.once('exit', (code, signal) => {
    if (!ready || api.killed) return;
    console.error(`The API of this suite ended by itself (${signal ?? code}):\n${output}`);
    process.exit(1);
  });

  for (const deadline = Date.now() + 60_000; ; await new Promise((r) => setTimeout(r, 250))) {
    if (api.exitCode !== null || Date.now() > deadline) {
      api.kill('SIGKILL');
      if (new RegExp(`EADDRINUSE[^\\n]*:${port}\\b`).test(output)) return { taken: output };
      throw new Error(`The API did not start:\n${output}`);
    }
    if (listening && await fetch(`${url}/health`).then((response) => response.ok, () => false)) break;
  }
  ready = true;

  return { api: {
    url,
    port,
    database,
    /** The last of what the process printed. */
    output: () => output,
    process: api,
    /** How it ended: 0 when it left by itself, null when it had to be killed. */
    async stop() {
      if (api.exitCode !== null) return api.exitCode;
      const gone = new Promise((resolve) => api.once('exit', resolve));
      api.kill();
      const force = setTimeout(() => api.kill('SIGKILL'), 30_000);
      const code = await gone;
      clearTimeout(force);
      return code;
    },
  } };
}

/** A store may have 128 content types, and a suite's database outlives a run: the types of earlier runs go. */
export async function forgetContentTypes(api) {
  const { createMysqlPool } = await import('../dist/core/database/mysql-executor.js');
  const pool = await createMysqlPool(api.database);
  try {
    for (const table of ['metaobject_entries', 'metaobject_definitions']) {
      await pool.query(`UPDATE ${table} SET deleted_at = NOW() WHERE deleted_at IS NULL`);
    }
  } finally {
    await pool.end();
  }
}
