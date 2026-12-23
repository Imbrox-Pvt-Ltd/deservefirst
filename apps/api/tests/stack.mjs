/**
 * apps/api · tests/stack.mjs
 * Which stack an end-to-end suite is allowed to touch, and nothing else.
 *
 * These suites WRITE. They register apps, issue tokens, create stores and
 * delete rows, and they used to default to a port and to a shared database:
 * `:5100`, `demo.localhost:5100`, `deservefirst_db`. Running `pnpm test` in one
 * worktree therefore wrote into whichever stack happened to be listening, which
 * during one afternoon was another developer's — twice — and silently corrupted
 * the evidence they were in the middle of gathering (**B82-017**).
 *
 * The rule here is the one the suites should always have had: a suite that
 * writes must be TOLD what to write to. An unset variable is a skip, never a
 * guess. A skipped suite is visible in the run's summary and costs a developer
 * a line of output; a suite that guesses costs somebody else their afternoon.
 *
 * Not a `*.test.mjs` file, so the runner does not collect it as a suite.
 * Layer: tests.
 */

import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

/** The repository root, from this file rather than from the working directory. */
export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');

const trimmed = (value) => {
  const text = String(value ?? '').trim();
  return text === '' ? null : text;
};

/**
 * The API an HTTP suite may drive, or null.
 *
 * No default. `API_TEST_URL` names a stack or there is no stack.
 */
export function apiBaseUrl() {
  return trimmed(process.env.API_TEST_URL);
}

/**
 * The storefront origin a commerce suite may post to, or null.
 *
 * Separate from `apiBaseUrl` because a storefront is reached by HOSTNAME — the
 * resolver turns the host into a store — so pointing a storefront suite at
 * `127.0.0.1` would exercise the "no such store" path and call it a pass.
 */
export function storeOrigin() {
  return trimmed(process.env.DF_STORE_ORIGIN);
}

/**
 * This worktree's own schema name, derived from where it is checked out.
 *
 * A hash of the path rather than the branch or the directory's name: two
 * worktrees of the same branch are two stacks, and a name like `agent-a80a…`
 * is both long and not guaranteed to be a legal identifier. Eight hex digits
 * collide at a rate nobody will meet with a dozen worktrees, and the base name
 * is kept in front of it so the schemas are still recognisable in a
 * `SHOW DATABASES`.
 */
export function schemaNameFor(serverUrl) {
  const base = new URL(serverUrl).pathname.replace(/^\//, '') || 'deservefirst';
  return `${base}_t${createHash('sha1').update(ROOT).digest('hex').slice(0, 8)}`;
}

function urlWithDatabase(serverUrl, database) {
  const url = new URL(serverUrl);
  url.pathname = `/${database}`;
  return url.toString();
}

/** Every table the migrations create. */
function migratedTables() {
  const directory = join(ROOT, 'migrations');
  const sql = readdirSync(directory)
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(directory, name), 'utf8'))
    .join('\n');
  return [...sql.matchAll(/^CREATE TABLE IF NOT EXISTS `(\w+)`/gim)].map((match) => match[1]);
}

/**
 * A database this worktree owns, provisioned if it does not exist yet.
 *
 * Returns null when `DATABASE_URL` is unset, which is the skip.
 *
 * Per worktree rather than per run. A schema created and dropped around every
 * run would cost seven seconds of DDL each time and leave nothing to inspect
 * when a test fails; one that persists is provisioned once and then costs a
 * single `SHOW TABLES`. `DF_TEST_DATABASE_URL` is honoured verbatim for the
 * developer who wants to name the schema themselves — including pointing two
 * suites at one database deliberately.
 *
 * `suffix` gives a suite a schema to itself. A suite that BOOTS the platform
 * needs one: booting re-syncs every system role, which rewrites the roles
 * another suite is asserting on in the same moment.
 *
 * `empty` gives it one with nothing in it, for a suite that makes the tables.
 */
export async function worktreeDatabase(suffix = '', { empty = false } = {}) {
  const explicit = trimmed(process.env.DF_TEST_DATABASE_URL);
  if (explicit && suffix === '') return explicit;

  const server = trimmed(process.env.DATABASE_URL);
  if (!server) return null;

  const schema = `${schemaNameFor(server)}${suffix}`;
  const target = urlWithDatabase(server, schema);

  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));

  // Connected without naming a database, because the database is what this is
  // about to create. `mysql` always exists and needs no privileges to open.
  const admin = await createMysqlPool(urlWithDatabase(server, 'mysql'));
  try {
    if (empty) await dropWorktreeDatabase(suffix);
    await admin.query(`CREATE DATABASE IF NOT EXISTS \`${schema}\` CHARACTER SET utf8mb4`);
  } finally {
    await admin.end();
  }
  if (empty) return target;

  /**
   * Provisioned when a table is missing, not on the strength of a flag.
   *
   * `db:sync` is idempotent but takes seven seconds, which is too much to pay
   * on every run, and a marker row saying "already done" would be a second
   * source of truth about the schema. One table was asked for once, and every
   * checkout that gained a table after its first run failed on it. The
   * migrations name them all.
   */
  const pool = await createMysqlPool(target);
  // Suites run side by side, and two that both made the tables made one of
  // them fail, which it reported as having no database and skipped itself.
  const turn = await pool.getConnection();
  try {
    await turn.query('SELECT GET_LOCK(?, 120)', [schema]);
    const [rows] = await turn.query('SHOW TABLES');
    const present = new Set(rows.map((row) => String(Object.values(row)[0])));
    const missing = migratedTables().filter((table) => !present.has(table));
    if (missing.length > 0) {
      console.log(`      (provisioning ${schema}: ${missing.length} tables to make)`);
      const { dbSync } = await import(join(ROOT, 'tools/platform-cli/src/db-sync.mjs'));
      // Its stores are the suites' own, so there is nothing to upgrade by hand.
      await dbSync(ROOT, { url: target, seededNext: true });
    }
    await turn.query('SELECT RELEASE_LOCK(?)', [schema]);
  } finally {
    turn.release();
    await pool.end();
  }

  return target;
}

/**
 * Drops the schema `worktreeDatabase(suffix)` made, for a suite that fills it.
 *
 * The name is worked out here and never taken from a caller, so it can only be
 * one this worktree made; without a suffix it would be the one suites share.
 */
export async function dropWorktreeDatabase(suffix) {
  if (!/^\w+$/.test(suffix ?? '')) throw new Error('Name the suite whose database this is.');
  const server = trimmed(process.env.DATABASE_URL);
  if (!server) return;
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const admin = await createMysqlPool(urlWithDatabase(server, 'mysql'));
  try {
    await admin.query(`DROP DATABASE IF EXISTS \`${schemaNameFor(server)}${suffix}\``);
  } finally {
    await admin.end();
  }
}

/** The line a suite prints when it has nothing to run against. */
export function skipNote(what, variable) {
  return `      (skipped — set ${variable} to name a ${what}; these suites WRITE, so they will not guess)`;
}
