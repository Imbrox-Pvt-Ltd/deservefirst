/**
 * Gift cards · tests/gift-card-statement.test.mjs
 * The two statements that move money — now compiled, not read as text.
 *
 * Batch 26 wrote this file to hold an assignment ORDER in place. MySQL
 * evaluates a `SET` list left to right and Postgres does not, so deducting the
 * balance and then deriving the status from it subtracted the amount twice on
 * MySQL: a £50 card with £10 spent came back `used` with £40 still on it. The
 * fix was to write `status` first, and this test existed because a reader
 * tidying that into a more natural order would have reintroduced it silently.
 *
 * **Batch 27 moved the guarantee.** `deduct` no longer contains SQL at all —
 * it describes the write and the Query Adapter orders the assignments, on every
 * dialect, from the expressions themselves (ADR 0007, `orderAssignments`). So
 * these tests now assert on the statement the repository actually PRODUCES,
 * which is a stronger claim than the one they used to make about its source:
 * source text can be right while the statement is wrong, and only one of those
 * reaches a customer's balance.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { mysqlDialect, postgresDialect } from '../../../../dist/core/list-engine/dialect.js';
import { SqlGiftCardRepository } from '../../../../dist/modules/gift-cards/infrastructure/index.js';
import { giftCardsManifest } from '../../../../dist/modules/gift-cards/gift-cards.manifest.js';
import { moduleRecorder } from '../../../core/query/tests/support/module-recorder.mjs';
import {
  storefrontContext,
  withRequestContext,
} from '../../../../dist/core/tenant-context/index.js';

/**
 * Records the statement instead of running it — through the real QueryGuard,
 * and with the scoped-table list taken from the MANIFEST rather than written
 * here (B31-004).
 *
 * It used to be a bare object with a `query` method, and `['gift_cards']` typed
 * beside it. Both are the shape that let B31-002 reach a running server: a
 * double with looser rules than production, and a restated list that cannot
 * disagree with the schema because it never consults it.
 */
const repositoryOn = (dialect) => {
  const recorder = moduleRecorder([giftCardsManifest], dialect);
  const repository = new SqlGiftCardRepository(
    recorder.runner,
    dialect,
    giftCardsManifest.resources[0],
    recorder.query,
  );
  return { runner: recorder, repository };
};

/** Runs one repository call under a store context and hands back the statement. */
const statementFrom = async (dialect, call) => {
  const { runner, repository } = repositoryOn(dialect);
  await withRequestContext(storefrontContext('store_1'), () => call(repository));
  return runner.calls[0];
};

test('deduct assigns status BEFORE the balance moves, on MySQL', async () => {
  /**
   * The property B26-002 broke, now produced by the adapter rather than by this
   * module remembering. Nothing in `deduct` says which order to use.
   */
  const { sql } = await statementFrom(mysqlDialect, (repo) => repo.deduct('gc1', 1000));

  const statusAt = sql.indexOf('`status` =');
  const balanceAt = sql.indexOf('`balance_minor` =');

  assert.ok(statusAt > -1 && balanceAt > -1, sql);
  assert.ok(statusAt < balanceAt, `status must read the pre-spend balance — got ${sql}`);
});

test('deduct never derives its status from an already-reduced balance', async () => {
  // The specific shape that was wrong: a subtraction inside the status CASE.
  const { sql } = await statementFrom(mysqlDialect, (repo) => repo.deduct('gc1', 1000));
  const statusClause = sql.slice(sql.indexOf('`status` ='), sql.indexOf('ELSE'));
  assert.ok(!/`balance_minor`\s*-/.test(statusClause), statusClause);
});

test('deduct refuses to take more than the card holds, in the WHERE', async () => {
  // The guard that makes two simultaneous checkouts safe. Nothing in the
  // application layer can substitute for it.
  const { sql, parameters } = await statementFrom(mysqlDialect, (repo) => repo.deduct('gc1', 1000));

  assert.match(sql, /WHERE[\s\S]*`balance_minor` >= \?/);
  assert.match(sql, /`status` <> \?/);
  assert.match(sql, /`expires_at` IS NULL/);
  assert.ok(parameters.includes(1000), parameters);
});

test('deduct is store-scoped without the module naming a tenant', async () => {
  /**
   * R7/R22. The predicate is injected by the adapter from ambient context — the
   * repository does not mention `store_id` anywhere any more.
   */
  const { sql, parameters } = await statementFrom(mysqlDialect, (repo) => repo.deduct('gc1', 1000));
  assert.match(sql, /`store_id` = \?/);
  assert.ok(parameters.includes('store_1'), parameters);
});

test('refund cannot take a card past what it was issued for', async () => {
  const { sql } = await statementFrom(mysqlDialect, (repo) => repo.refund('gc1', 500));
  assert.match(sql, /WHERE[\s\S]*`initial_balance_minor`/);
});

test('the same calls spell themselves for Postgres', async () => {
  /**
   * The point of the adapter, and the thing ADR 0002 needs: one module, two
   * engines, no rewrite. Postgres sees the old row natively, so the author's
   * order stands there — and the result is the same.
   */
  const { sql, parameters } = await statementFrom(postgresDialect, (repo) =>
    repo.deduct('gc1', 1000),
  );

  assert.match(sql, /"balance_minor" >= \$/);
  // $7, not $1: the SET values bind first because they are written first.
  assert.match(sql, /"store_id" = \$\d+/);
  assert.ok(!sql.includes('`'), 'no MySQL quoting may survive into a Postgres statement');
  assert.ok(!sql.includes('CURRENT_TIMESTAMP(3)'), 'nor a MySQL timestamp spelling');
  assert.ok(parameters.includes('store_1'));
});

test('the module authors no SQL at all any more', () => {
  /**
   * The claim this pilot exists to make. Kept as a source assertion because it
   * is a statement about the FILE rather than about a statement: the point is
   * that nothing here can drift back to a dialect spelling.
   */
  const source = readFileSync(
    new URL('../infrastructure/index.ts', import.meta.url),
    'utf8',
  );

  for (const leak of ['CURRENT_TIMESTAMP', 'SELECT ', 'UPDATE ', 'quoteIdentifier', 'Binder']) {
    assert.ok(!source.includes(leak), `"${leak}" is back in the gift-cards repository`);
  }
});
