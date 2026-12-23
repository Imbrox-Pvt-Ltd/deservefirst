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

const freePort = () =>
  new Promise((resolve, reject) => {
    const probe = createServer().once('error', reject);
    probe.listen(0, () => {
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

/** The process alone, on a database that is ready. */
export async function runApi(database, extra = {}) {
  const port = await freePort();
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
      ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  for (const stream of [api.stdout, api.stderr]) {
    stream.on('data', (chunk) => { output = `${output}${chunk}`.slice(-4000); });
  }
  // Whatever ends the suite takes the API with it.
  process.once('exit', () => api.kill('SIGKILL'));

  for (const deadline = Date.now() + 60_000; ; await new Promise((r) => setTimeout(r, 250))) {
    if (api.exitCode !== null || Date.now() > deadline) {
      api.kill('SIGKILL');
      throw new Error(`The API did not start:\n${output}`);
    }
    if (await fetch(`${url}/health`).then((response) => response.ok, () => false)) break;
  }

  return {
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
  };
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
