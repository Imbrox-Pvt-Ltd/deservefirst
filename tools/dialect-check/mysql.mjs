/**
 * Tools · dialect-check/mysql.mjs
 * Runs the same adapter statements as postgres.mjs, against a REAL MariaDB /
 * MySQL server.
 *
 * Postgres was the engine nobody executed until Batch 34. MariaDB is the
 * engine the platform actually runs, and dialect:check never executed a
 * statement there either — a MySQL spelling that happens to parse on Postgres
 * is not evidence, and B26-002 is a wrong ANSWER rather than a syntax error.
 *
 * Credentials come from the environment. Nothing in this file names a
 * password: `DIALECT_CHECK_MYSQL_URL` or `DATABASE_URL` if it is already a
 * mysql URL, otherwise user `root` with an empty password against
 * `DIALECT_CHECK_MYSQL_DB` (default `deservefirst_dialect_check_mysql`).
 *
 * Skips loudly when no server is reachable, and fails hard under
 * `DIALECT_CHECK_REQUIRED=1`.
 * Layer: tooling.
 */

import { createRequire } from 'node:module';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { collectCases, collectGiftCardDeduct, DIST } from './collect.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');

/**
 * `pnpm dialect:check` does not pass `--env-file`. The API does. Load the
 * worktree `.env` here so MariaDB credentials come from the same private file
 * the rest of the lane uses, without writing a password into this script.
 * Existing environment wins, so a pipeline can still override.
 */
function loadWorktreeEnv() {
  const path = join(ROOT, '.env');
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq < 1) continue;
    const key = trimmed.slice(0, eq);
    if (process.env[key] === undefined) process.env[key] = trimmed.slice(eq + 1);
  }
}

loadWorktreeEnv();

const DATABASE = process.env.DIALECT_CHECK_MYSQL_DB ?? 'deservefirst_dialect_check_mysql';

if (DATABASE === 'deservefirst_db') {
  console.error('dialect check refuses to touch deservefirst_db');
  process.exit(1);
}

const green = (text) => `\u001b[32m${text}\u001b[0m`;
const red = (text) => `\u001b[31m${text}\u001b[0m`;
const dim = (text) => `\u001b[2m${text}\u001b[0m`;

function mysqlUrl() {
  const explicit = process.env.DIALECT_CHECK_MYSQL_URL?.trim();
  if (explicit) return explicit;
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl && databaseUrl.startsWith('mysql')) {
    const url = new URL(databaseUrl);
    url.pathname = `/${DATABASE}`;
    return url.toString();
  }
  return `mysql://root@127.0.0.1:3306/${DATABASE}`;
}

function parseMysqlUrl(url) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: parsed.port ? Number(parsed.port) : 3306,
    user: decodeURIComponent(parsed.username || 'root'),
    password: decodeURIComponent(parsed.password || ''),
    database: parsed.pathname.replace(/^\//, '') || DATABASE,
    multipleStatements: true,
  };
}

async function openPool() {
  const require = createRequire(join(ROOT, 'apps/api/package.json'));
  const mysql = require('mysql2/promise');
  const config = parseMysqlUrl(mysqlUrl());
  const admin = await mysql.createConnection({
    host: config.host,
    port: config.port,
    user: config.user,
    password: config.password,
    multipleStatements: true,
  });
  try {
    await admin.query(
      `CREATE DATABASE IF NOT EXISTS \`${config.database}\` CHARACTER SET utf8mb4`,
    );
  } finally {
    await admin.end();
  }
  return mysql.createPool({ ...config, waitForConnections: true, connectionLimit: 2 });
}

function assertMysqlPlaceholders(sql, parameters, label) {
  const count = [...sql.matchAll(/\?/g)].length;
  if (count !== parameters.length) {
    throw new Error(
      `${label}: statement has ${count} '?' placeholders but ${parameters.length} values were bound`,
    );
  }
}

async function main() {
  const required = process.env.DIALECT_CHECK_REQUIRED === '1';
  let pool;
  try {
    pool = await openPool();
    await pool.query('SELECT 1');
  } catch (error) {
    const message = `no MariaDB/MySQL server for "${DATABASE}" — dialect check skipped (${error.message})`;
    console.log(required ? red(message) : dim(message));
    if (!required) {
      console.log(dim('  set DIALECT_CHECK_REQUIRED=1 to make this a failure instead'));
    }
    process.exit(required ? 1 : 0);
  }

  try {
    const schema = readFileSync(join(HERE, 'schema.mysql.sql'), 'utf8');
    await pool.query(schema);
    console.log(dim(`  applied the check schema to MariaDB "${DATABASE}"`));

    const { mysqlDialect } = await import(`${DIST}/core/list-engine/dialect.js`);
    const cases = await collectCases(mysqlDialect);

    let failed = 0;
    console.log(`\nRunning ${cases.length} adapter statements on MariaDB (${DATABASE})\n`);

    for (const { label, sql, parameters } of cases) {
      const connection = await pool.getConnection();
      try {
        assertMysqlPlaceholders(sql, parameters ?? [], label);
        await connection.beginTransaction();
        await connection.query(sql, parameters ?? []);
        await connection.rollback();
        console.log(`  ${green('ok')}    ${label}`);
      } catch (error) {
        failed += 1;
        try {
          await connection.rollback();
        } catch {
          /* already failed */
        }
        const detail = String(error.message ?? error)
          .split('\n')
          .filter((line) => line.trim() !== '')
          .slice(0, 2)
          .join(' / ');
        console.log(`  ${red('FAIL')}  ${label}`);
        console.log(`        ${dim(sql.replace(/\s+/g, ' ').slice(0, 160))}`);
        console.log(`        ${red(detail)}`);
      } finally {
        connection.release();
      }
    }

    /**
     * B26-002, executed rather than compiled.
     *
     * A card holding 2000, spend 1000. Status must stay `active` and the
     * balance must be 1000. If MySQL evaluated SET left to right in author
     * order, status would see the reduced balance and mark the card `used`.
     */
    try {
      await pool.query(
        'INSERT INTO `gift_cards` (`id`, `store_id`, `initial_balance_minor`, `balance_minor`, `status`) VALUES (?, ?, ?, ?, ?)',
        ['gc1', 's1', 2000, 2000, 'active'],
      );
      const deduct = await collectGiftCardDeduct(mysqlDialect, 1000);
      assertMysqlPlaceholders(deduct.sql, deduct.parameters ?? [], 'giftCards.deduct B26-002');
      await pool.query(deduct.sql, deduct.parameters ?? []);
      const [rows] = await pool.query(
        'SELECT `balance_minor`, `status` FROM `gift_cards` WHERE `id` = ? AND `store_id` = ?',
        ['gc1', 's1'],
      );
      const row = rows[0];
      const balance = Number(row?.balance_minor);
      const status = String(row?.status ?? '');
      if (balance !== 1000 || status !== 'active') {
        throw new Error(
          `B26-002: after spending 1000 of 2000 expected balance 1000 and status active, got balance ${balance} status ${status}`,
        );
      }
      console.log(`  ${green('ok')}    giftCards.deduct B26-002 (partial spend stays active)`);
    } catch (error) {
      failed += 1;
      console.log(`  ${red('FAIL')}  giftCards.deduct B26-002 (partial spend stays active)`);
      console.log(`        ${red(String(error.message ?? error))}`);
    }

    const total = cases.length;
    console.log(
      failed === 0
        ? green(`\nAll ${total} statements parse and run on MariaDB.\n`)
        : red(`\n${failed} failure(s) on MariaDB (${total} statements).\n`),
    );
    process.exit(failed === 0 ? 0 : 1);
  } finally {
    await pool.end();
  }
}

await main();
