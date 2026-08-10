/**
 * Auth · tests/session-revocation.test.mjs
 * Ending every session a person holds — on the database this platform runs on.
 *
 * This pins a bug that was live and invisible. `revokeAllForUser` built ONE
 * parameter array, `[at, userId]`, and shared it between a read whose first
 * placeholder was `p(2)` and a write whose first was `p(1)`. On Postgres that
 * is correct, because `$2` names its parameter. On **MySQL** every placeholder
 * renders as `?` and binds by position, so the read became
 * `WHERE user_id = <timestamp>`, matched nothing, returned 0 and skipped the
 * write entirely.
 *
 * So on MySQL nobody's sessions were ever revoked. Password reset says in its
 * own comment that leaving other sessions alive "makes the whole reset
 * theatre" — it had been theatre, and removing a colleague would have been too:
 * their cookie kept working after they were walked out.
 *
 * **Batch 28 removed the shape rather than the symptom.** There is no read any
 * more, and no placeholder for anybody to number: the repository issues one
 * UPDATE through the Query Adapter and returns what the database says it
 * changed. So these tests moved with it — they no longer inspect two statements
 * for a numbering mistake, they assert the properties that mistake violated:
 *
 *   the right person's sessions are the ones revoked,
 *   the count is the UPDATE's own rather than a separate read's,
 *   and both dialects agree.
 *
 * The both-dialect loop stays. A Postgres-only test would have passed
 * throughout the entire life of the original bug.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SqlSessionRepository } from '../../../dist/auth/infrastructure/session.repository.js';
import { mysqlDialect, postgresDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';

/**
 * An executor that answers like a positional driver.
 *
 * `?` placeholders are substituted in the order they appear, which is exactly
 * what MySQL does and exactly what the original bug depended on. The double
 * therefore still has teeth: a statement whose values are collected out of
 * textual order revokes the wrong rows here, just as it did in production.
 */
const executorFor = (sessions) => {
  const seen = [];
  return {
    seen,
    query: async (sql, parameters) => {
      seen.push({ sql, parameters });
      return [];
    },
    execute: async (sql, parameters) => {
      seen.push({ sql, parameters });

      /**
       * Which value the driver really compares against `user_id`.
       *
       * On MySQL that is decided by POSITION: the nth `?` takes the nth
       * parameter. On Postgres the placeholder names its own parameter. Working
       * it out the way each driver would is what makes this double able to
       * reproduce the bug rather than merely describe it.
       */
      const unquoted = sql.replace(/[`"]/g, '');
      const named = /user_id = \$(\d+)/.exec(unquoted);
      const compared = named
        ? parameters[Number(named[1]) - 1]
        : parameters[[...unquoted.slice(0, unquoted.indexOf('user_id ='))].filter((c) => c === '?').length];

      let affected = 0;
      for (const row of sessions) {
        if (row.userId === compared && !row.revoked) {
          row.revoked = true;
          affected += 1;
        }
      }
      return { affectedRows: affected };
    },
  };
};

const repositoryFor = (executor, dialect) =>
  new SqlSessionRepository(new Query(executor, dialect, { storeScopedTables: [] }));

for (const [name, dialect] of [
  ['mysql', mysqlDialect],
  ['postgres', postgresDialect],
]) {
  test(`revoking every session for a user revokes THEIR sessions on ${name}`, async () => {
    const sessions = [
      { userId: 'user-1', revoked: false },
      { userId: 'user-1', revoked: false },
      { userId: 'someone-else', revoked: false },
    ];
    const executor = executorFor(sessions);

    const count = await repositoryFor(executor, dialect).revokeAllForUser(
      'user-1',
      new Date('2026-08-09T00:00:00Z'),
    );

    assert.equal(count, 2, 'both of this person’s live sessions must be revoked');
    assert.ok(
      sessions.filter((row) => row.revoked).every((row) => row.userId === 'user-1'),
      'and nobody else’s',
    );
    assert.ok(
      executor.seen.some((entry) => /^\s*UPDATE/i.test(entry.sql)),
      'finding sessions and not revoking them is the failure this test exists for',
    );
  });

  test(`the count comes from the UPDATE itself on ${name}`, async () => {
    /**
     * It used to come from a preceding SELECT, so a session revoked by somebody
     * else between the two statements was reported as revoked by this one. One
     * statement cannot disagree with itself.
     */
    const executor = executorFor([{ userId: 'user-1', revoked: true }]);
    const count = await repositoryFor(executor, dialect).revokeAllForUser('user-1', new Date());

    assert.equal(count, 0, 'an already-revoked session is not revoked again');
    assert.equal(
      executor.seen.filter((entry) => /^\s*SELECT/i.test(entry.sql)).length,
      0,
      'there is no read to disagree with the write',
    );
  });

  test(`the session that is kept is excluded, on ${name}`, async () => {
    // Password reset keeps the session doing the resetting; every other one goes.
    const executor = executorFor([{ userId: 'user-1', revoked: false }]);
    await repositoryFor(executor, dialect).revokeAllForUser('user-1', new Date(), 'keep-me');

    const update = executor.seen.find((entry) => /^\s*UPDATE/i.test(entry.sql));
    assert.ok(update.parameters.includes('keep-me'), update.parameters);
    assert.match(update.sql.replace(/[`"]/g, ''), /id <>/);
  });
}
