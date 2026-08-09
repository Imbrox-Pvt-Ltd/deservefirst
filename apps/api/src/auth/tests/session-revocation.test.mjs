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
 * The test runs against BOTH dialects deliberately. A Postgres-only test would
 * have passed throughout the whole life of the bug.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SqlSessionRepository } from '../../../dist/auth/infrastructure/session.repository.js';
import { mysqlDialect, postgresDialect } from '../../../dist/core/list-engine/dialect.js';

/**
 * An executor that answers like a positional driver.
 *
 * `?` placeholders are substituted in the order they appear, which is exactly
 * what MySQL does and exactly what the bug depended on. The rows it returns are
 * whatever matches the value that actually landed in the `user_id` comparison.
 */
const executorFor = (sessions) => {
  const seen = [];
  return {
    seen,
    query: async (sql, parameters) => {
      seen.push({ sql, parameters });

      if (/^\s*SELECT/i.test(sql)) {
        // Which value the driver would really compare against `user_id`.
        const positional = sql.includes('$') ? null : 0;
        const userIdArgument =
          positional === null
            ? parameters[Number(/user_id`? = \$(\d+)/.exec(sql)?.[1] ?? 1) - 1]
            : parameters[0];

        return sessions.filter((row) => row.userId === userIdArgument && !row.revoked);
      }

      // The update. Mark what it claims to have revoked.
      for (const row of sessions) {
        if (!row.revoked) row.revoked = true;
      }
      return [];
    },
  };
};

for (const [name, dialect] of [
  ['mysql', mysqlDialect],
  ['postgres', postgresDialect],
]) {
  test(`revoking every session for a user works on ${name}`, async () => {
    const sessions = [
      { userId: 'user-1', revoked: false },
      { userId: 'user-1', revoked: false },
      { userId: 'someone-else', revoked: false },
    ];
    const executor = executorFor(sessions);
    const repository = new SqlSessionRepository(executor, dialect);

    const count = await repository.revokeAllForUser('user-1', new Date('2026-08-09T00:00:00Z'));

    assert.equal(count, 2, 'both of this person’s live sessions must be found');
    assert.ok(
      executor.seen.some((entry) => /^\s*UPDATE/i.test(entry.sql)),
      'finding sessions and not revoking them is the failure this test exists for',
    );
  });

  test(`the read's first bound value is the USER on ${name}, not the timestamp`, async () => {
    /**
     * The bug in one assertion. Whatever the placeholder syntax, the value the
     * driver compares against `user_id` has to be the user id.
     */
    const executor = executorFor([{ userId: 'user-1', revoked: false }]);
    const repository = new SqlSessionRepository(executor, dialect);
    await repository.revokeAllForUser('user-1', new Date('2026-08-09T00:00:00Z'));

    const read = executor.seen.find((entry) => /^\s*SELECT/i.test(entry.sql));
    assert.equal(
      read.parameters[0],
      'user-1',
      'a positional driver binds the first parameter to the first placeholder',
    );
  });
}
