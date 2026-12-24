/**
 * Auth · tests/invitation-order.test.mjs
 * An invitation to several stores is several seats made in the same instant,
 * and is named by the first. The order must not be the database's choice: a
 * screen that is told another name throws away what is being typed beside it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SqlStaffAccessRepository } from '../../../dist/auth/infrastructure/staff-access.repository.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';

test('the seats of one invitation always come in the same order', async () => {
  const seen = [];
  const executor = { query: async (sql) => (seen.push(sql), []) };
  const query = new Query(executor, mysqlDialect, { storeScopedTables: [] });
  await new SqlStaffAccessRepository(query, () => []).records('org_1').invitations();
  const list = seen.find((sql) => sql.includes('`invitation_id`'));
  assert.match(list, /ORDER BY `m`\.`created_at` DESC, `m`\.`id` DESC/i);
});
