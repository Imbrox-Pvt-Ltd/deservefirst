/**
 * Gift cards · tests/gift-card-statement.test.mjs
 * The two statements that move money, read as text.
 *
 * These assert the SHAPE of the SQL rather than its effect, which is unusual
 * and deliberate. The bug they exist for is not expressible in a unit test
 * against the domain, because it is not a domain bug: it is a difference
 * between two dialects.
 *
 * **MySQL evaluates a `SET` list left to right, and a later assignment sees the
 * NEW value of a column assigned earlier. Postgres evaluates every assignment
 * against the old row.** So this statement:
 *
 *     SET balance_minor = balance_minor - 1000,
 *         status = CASE WHEN balance_minor - 1000 <= 0 THEN 'used' ELSE 'active' END
 *
 * subtracts 1000 once on Postgres and twice on MySQL. It was written that way,
 * and a £50 card with £10 spent came back marked `used` with £40 still on it —
 * a customer's remaining balance destroyed by a partial redemption, found only
 * by spending a real card against the real database.
 *
 * The fix is to compute the status first, from the pre-spend balance. That is
 * an ordering a reader could quite reasonably "tidy up", so the ordering is what
 * these tests hold.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(new URL('../infrastructure/index.ts', import.meta.url), 'utf8');

/** The body of one method, so an assertion cannot drift onto a neighbour. */
function methodBody(name) {
  const at = source.indexOf(`async ${name}(`);
  assert.ok(at > -1, `${name} should exist`);
  const next = source.indexOf('\n  async ', at + 1);
  return source.slice(at, next === -1 ? source.length : next);
}

test('deduct assigns status BEFORE balance, or MySQL subtracts twice', () => {
  const body = methodBody('deduct');
  const statusAt = body.indexOf("q('status')} = CASE");
  const balanceAt = body.indexOf("q('balance_minor')} = ");

  assert.ok(statusAt > -1, 'deduct should still derive a status');
  assert.ok(balanceAt > -1, 'deduct should still change the balance');
  assert.ok(
    statusAt < balanceAt,
    'status must be computed from the PRE-spend balance — see the header of this file',
  );
});

test('deduct never computes its status from an arithmetic expression on the balance', () => {
  /**
   * The specific shape that was wrong. Even placed first it would be fragile,
   * and it is never needed: the `>= ?` guard in the WHERE means "this spend
   * takes everything" is exactly `balance_minor <= ?`.
   */
  const body = methodBody('deduct');
  const statusClause = body.slice(body.indexOf("q('status')} = CASE"), body.indexOf('ELSE'));

  assert.ok(
    !/balance_minor'\)\}\s*-/.test(statusClause),
    'a subtraction inside the status CASE is the double-decrement bug',
  );
});

test('deduct refuses to take more than the card holds, in the WHERE', () => {
  // The guard that makes two simultaneous checkouts safe. Nothing in the
  // application layer can substitute for it.
  const body = methodBody('deduct');
  assert.match(body, /balance_minor'\)\}\s*>=/, 'the balance must be part of the WHERE');
  assert.match(body, /status'\)\}\s*<>\s*'disabled'/);
  assert.match(body, /expires_at'\)\}\s*IS NULL OR/);
  assert.match(body, /return result\.affectedRows > 0/, 'and the caller must be told');
});

test('refund cannot take a card past what it was issued for', () => {
  /**
   * The ceiling is in the WHERE rather than in a caller. A bug upstream must
   * not be able to mint money, which is the same reason the deduction's floor
   * is there.
   */
  const body = methodBody('refund');
  assert.match(body, /initial_balance_minor/, 'the face value must bound the refund');
  assert.ok(
    body.indexOf('initial_balance_minor') > body.indexOf('WHERE'),
    'and it must bound it in the WHERE, not in a comment',
  );
});

test('every statement in this file is store-scoped', () => {
  // R7/R22. A card issued by one shop must not be spendable at another even if
  // somebody types the code there.
  for (const name of ['findByHash', 'deduct', 'refund']) {
    assert.match(methodBody(name), /store_id'\)\}\s*=/, `${name} must carry a store predicate`);
  }
});
