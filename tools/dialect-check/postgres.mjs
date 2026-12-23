/**
 * Tools · dialect-check/postgres.mjs
 * Runs adapter-produced statements against a REAL Postgres server.
 *
 * **Why this exists.** ADR 0002 targets Postgres; the platform runs MySQL. For
 * eight batches the dialect claim has been compile-level — "the adapter renders
 * for both engines" — and never executed. Three bugs came out of that gap in
 * two batches, all the same shape and all invisible to a green suite:
 *
 *   · **B33-001** `writeLogs` wrote a literal `?` where `$1` belongs.
 *   · **B33-004** a Postgres arm used `query`, which cannot report a row count.
 *   · **B34-001** an upsert ended in `ON DUPLICATE KEY UPDATE`.
 *
 * The first and third are SYNTAX errors on Postgres. Nothing could have caught
 * them except running them there, which is what this does.
 *
 * **How.** The repositories are asked for their statements with the Postgres
 * dialect — through a runner that records instead of executing — and each one
 * is then `PREPARE`d and `EXECUTE`d on a real server. `PREPARE` is what makes
 * this meaningful: it forces Postgres to parse and plan the statement with its
 * `$n` placeholders, which is precisely what a literal `?` fails.
 *
 * **What it is not.** Not a claim that the platform runs on Postgres. The
 * schema here is minimal and loosely typed, and nothing about migrations,
 * transactions or the driver is covered. It answers exactly one question — does
 * the SQL this adapter emits parse and run on Postgres — and that is the
 * question the three bugs above were on the wrong side of.
 *
 * Skips with a message, and exit code 0, when no server is reachable: a
 * developer without Postgres should not be blocked, and CI that wants this
 * enforced sets `DIALECT_CHECK_REQUIRED=1`.
 */

import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { collectCases, collectGiftCardDeduct, DIST } from './collect.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const DATABASE = process.env.DIALECT_CHECK_DB ?? 'deservefirst_dialect_check';

if (DATABASE === 'deservefirst_db') {
  console.error('dialect check refuses to touch deservefirst_db');
  process.exit(1);
}

const green = (text) => `\u001b[32m${text}\u001b[0m`;
const red = (text) => `\u001b[31m${text}\u001b[0m`;
const dim = (text) => `\u001b[2m${text}\u001b[0m`;

function psql(sql) {
  return execFileSync('psql', ['-d', DATABASE, '-v', 'ON_ERROR_STOP=1', '-qtAc', sql], {
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
}

function serverReachable() {
  try {
    psql('SELECT 1');
    return true;
  } catch {
    return false;
  }
}

/** A Postgres literal for a bound value — test data only, never user input. */
function literal(value) {
  if (value === null || value === undefined) return 'NULL';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  if (value instanceof Date) return `'${value.toISOString()}'::timestamptz`;
  return `'${String(value).replace(/'/g, "''")}'`;
}

/**
 * Refuses a statement whose `$n` do not run left to right.
 *
 * Throws rather than returning a verdict, so it lands in the same failure
 * report as a syntax error — an out-of-order binding IS the same class of
 * defect, and separating them would suggest one is advisory.
 */
function assertPlaceholdersAscend(sql, parameters, label) {
  const order = [...sql.matchAll(/\$(\d+)/g)].map((match) => Number(match[1]));
  const ascending = [...order].sort((a, b) => a - b);

  if (order.some((value, at) => value !== ascending[at])) {
    throw new Error(
      `${label}: placeholders are written ${order.join(', ')} — a value is bound at a ` +
        'different moment than its slot is written, so it fills the wrong one (B37-001)',
    );
  }

  const highest = order.length === 0 ? 0 : Math.max(...order);
  if (highest !== parameters.length) {
    throw new Error(
      `${label}: highest placeholder is $${highest} but ${parameters.length} values were bound`,
    );
  }
}

function runStatement(sql, parameters, index) {
  const name = `dialect_check_${index}`;
  const args = parameters.map(literal).join(', ');
  const execute = parameters.length > 0 ? `EXECUTE ${name}(${args})` : `EXECUTE ${name}`;
  psql(`BEGIN; PREPARE ${name} AS ${sql}; ${execute}; ROLLBACK;`);
}

async function main() {
  if (!serverReachable()) {
    const required = process.env.DIALECT_CHECK_REQUIRED === '1';
    const message = `no Postgres server on "${DATABASE}" — dialect check skipped`;
    console.log(required ? red(message) : dim(message));
    if (!required) {
      console.log(dim('  set DIALECT_CHECK_REQUIRED=1 to make this a failure instead'));
    }
    process.exit(required ? 1 : 0);
  }

  /**
   * Apply the schema, EVERY run.
   *
   * **B36-006.** This used to be guarded by `if (tables === 0)`, so the file was
   * applied once and never again — and a table added to `schema.sql` afterwards
   * simply never appeared. Batch 36 added `checkouts`, ran the checker, and got
   * `relation "checkouts" does not exist` against a schema file that plainly
   * declares it. The comment here even said the file "drops and recreates the
   * schema", which was true of the FILE and false of the code beside it: the
   * guard meant it did so exactly once in the database's lifetime.
   *
   * `schema.sql` opens with `DROP SCHEMA public CASCADE`, so applying it every
   * run is idempotent by construction, and the database exists for nothing else
   * — its name says so, and `DIALECT_CHECK_DB` is the only way to point this at
   * anything different.
   */
  execFileSync('psql', ['-d', DATABASE, '-q', '-v', 'ON_ERROR_STOP=1', '-f', join(HERE, 'schema.sql')], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  console.log(dim(`  applied the check schema to "${DATABASE}"`));

  /**
   * Start from empty, whatever a previous run or a previous VERSION of this
   * checker left behind. Each statement rolls back now, but a checker that
   * depended on that having always been true would be a checker whose result
   * varied with its own history — which is what it is here to rule out.
   */
  psql(
    "DO $$DECLARE t text; BEGIN FOR t IN SELECT tablename FROM pg_tables " +
      "WHERE schemaname='public' LOOP EXECUTE format('TRUNCATE TABLE %I', t); END LOOP; END$$;",
  );

  const { postgresDialect } = await import(`${DIST}/core/list-engine/dialect.js`);
  const cases = await collectCases(postgresDialect);

  let failed = 0;
  console.log(`\nRunning ${cases.length} adapter statements on Postgres (${DATABASE})\n`);

  for (const [index, { label, sql, parameters }] of cases.entries()) {
    try {
      /**
       * Placeholders ascend, checked on EVERY statement — **B37-001**.
       *
       * Postgres numbers its placeholders, so `$4` appearing before `$3` means
       * a value was bound at a different moment than its slot was written. That
       * is not a syntax error and Postgres will happily run it: B36-007 was a
       * facet predicate reading `LOWER(COALESCE(product_type, 'Shirts')) IN
       * (LOWER(''))`, which parses, runs, raises nothing and returns no rows.
       * A checker that only asks "does this execute" says `ok` to it.
       *
       * Free to apply here because the statements are already collected, and it
       * covers every construct any repository builds rather than the handful a
       * unit test thought to enumerate. MySQL cannot be checked this way at all
       * — every placeholder is `?` — which is the whole reason the bug survived
       * six batches on a MySQL install.
       */
      assertPlaceholdersAscend(sql, parameters ?? [], label);
      runStatement(sql, parameters ?? [], index);
      console.log(`  ${green('ok')}    ${label}`);
    } catch (error) {
      failed += 1;
      const detail = String(error.stderr ?? error.message)
        .split('\n')
        .filter((line) => line.trim() !== '')
        .slice(0, 2)
        .join(' / ');
      console.log(`  ${red('FAIL')}  ${label}`);
      console.log(`        ${dim(sql.replace(/\s+/g, ' ').slice(0, 160))}`);
      console.log(`        ${red(detail)}`);
    }
  }

  /**
   * B26-002, executed rather than compiled.
   *
   * Same spend as the MariaDB checker: 1000 of 2000. Postgres evaluates every
   * assignment against the old row, so this is the answer MySQL must match.
   */
  try {
    psql(
      `INSERT INTO gift_cards (id, store_id, initial_balance_minor, balance_minor, status) ` +
        `VALUES ('gc1', 's1', 2000, 2000, 'active')`,
    );
    const deduct = await collectGiftCardDeduct(postgresDialect, 1000);
    assertPlaceholdersAscend(deduct.sql, deduct.parameters ?? [], 'giftCards.deduct B26-002');
    const args = (deduct.parameters ?? []).map(literal).join(', ');
    const execute =
      (deduct.parameters ?? []).length > 0
        ? `EXECUTE dialect_check_b26(${args})`
        : `EXECUTE dialect_check_b26`;
    psql(`PREPARE dialect_check_b26 AS ${deduct.sql}; ${execute};`);
    const row = psql(
      `SELECT balance_minor::text || ' ' || status FROM gift_cards WHERE id = 'gc1' AND store_id = 's1'`,
    ).trim();
    if (row !== '1000 active') {
      throw new Error(
        `B26-002: after spending 1000 of 2000 expected "1000 active", got "${row}"`,
      );
    }
    console.log(`  ${green('ok')}    giftCards.deduct B26-002 (partial spend stays active)`);
  } catch (error) {
    failed += 1;
    const detail = String(error.stderr ?? error.message)
      .split('\n')
      .filter((line) => line.trim() !== '')
      .slice(0, 2)
      .join(' / ');
    console.log(`  ${red('FAIL')}  giftCards.deduct B26-002 (partial spend stays active)`);
    console.log(`        ${red(detail)}`);
  }

  console.log(
    failed === 0
      ? green(`\nAll ${cases.length} statements parse and run on Postgres.\n`)
      : red(`\n${failed} of ${cases.length} statements failed on Postgres.\n`),
  );
  process.exit(failed === 0 ? 0 : 1);
}

await main();
