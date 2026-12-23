/**
 * Auth · tests/staff-repository.test.mjs
 * The store Users screen reads `GET /auth/staff`, and that list has to be
 * THIS store's people with every role that lets them in.
 *
 * Two defects lived in the same query, and the seed hid both.
 *
 * `memberships` is organisation-scoped. The adapter injects `organization_id`
 * and never `store_id`. The repository's own comment claimed the opposite, so
 * the store predicate was left off — and a colleague who can open Acme India
 * appeared on Acme US's staff list, with no role, because their India
 * assignment did not match the US join.
 *
 * The role join then matched only `ra.store_id = storeId`. The seed owner
 * holds "Organization owner" with `store_id` NULL, so the screen named
 * "Store administrator" alone. The file header already said showing only the
 * first role would misdescribe the seat.
 *
 * These tests read the SQL the repository actually issues, and the rows it
 * aggregates. A test that named the seed users would still pass if the
 * predicate moved to a different store; the last one flips only the store id
 * the method is asked for.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { SqlStaffRepository } from '../../../dist/auth/infrastructure/staff.repository.js';
import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { Query } from '../../../dist/core/query/index.js';
import {
  platformContext,
  withRequestContext,
} from '../../../dist/core/tenant-context/index.js';

const recorder = (rows = []) => {
  const calls = [];
  return {
    calls,
    query: async (sql, parameters) => {
      calls.push({ sql, parameters });
      return rows;
    },
    execute: async (sql, parameters) => {
      calls.push({ sql, parameters });
      return { affectedRows: 0 };
    },
  };
};

const merchantContext = (storeId, organizationId = 'seed-org') => ({
  ...platformContext(),
  storeId,
  organizationId,
  accessType: 'staff',
});

const issuedSql = async (storeId) => {
  const runner = recorder();
  const repository = new SqlStaffRepository(
    new Query(runner, mysqlDialect, {
      storeScopedTables: [],
      organizationScopedTables: ['memberships', 'roles', 'role_assignments'],
    }),
  );

  await withRequestContext(merchantContext(storeId), () => repository.forStore(storeId));
  assert.equal(runner.calls.length, 1, 'the staff list is one query');
  return runner.calls[0];
};

test('the staff list asks for this store, not every membership in the organisation', async () => {
  const { sql, parameters } = await issuedSql('seed-store-us');
  const unquoted = sql.replace(/[`"]/g, '');

  /**
   * The adapter still injects the organisation — that is the table's declared
   * boundary. The store predicate is the one the repository has to write,
   * because memberships is not store-scoped and the adapter will not add it.
   */
  assert.match(unquoted, /organization_id/);
  assert.match(unquoted, /m\.store_id = \?/);
  assert.ok(
    parameters.includes('seed-store-us'),
    `the store id must be bound, got ${JSON.stringify(parameters)}`,
  );
  assert.ok(
    parameters.includes('seed-org'),
    `the organisation id must still be bound, got ${JSON.stringify(parameters)}`,
  );
});

test('organisation roles with no store_id are joined, not dropped', async () => {
  const { sql } = await issuedSql('seed-store-us');
  const unquoted = sql.replace(/[`"]/g, '');

  assert.match(unquoted, /ra\.store_id = \?/);
  assert.match(unquoted, /ra\.store_id IS NULL/);
  assert.match(unquoted, /ra\.organization_id = .*m\.organization_id/);
});

test('the same person holding two roles is one staff row naming both', async () => {
  const runner = recorder([
    {
      user_id: 'seed-user',
      email: 'dev@acme.test',
      first_name: 'Dev',
      last_name: 'User',
      status: 'active',
      joined_at: '2026-12-22T17:23:34.000Z',
      role_name: 'Store administrator',
      role_system: 1,
    },
    {
      user_id: 'seed-user',
      email: 'dev@acme.test',
      first_name: 'Dev',
      last_name: 'User',
      status: 'active',
      joined_at: '2026-12-22T17:23:34.000Z',
      role_name: 'Organization owner',
      role_system: 1,
    },
  ]);
  const repository = new SqlStaffRepository(
    new Query(runner, mysqlDialect, {
      storeScopedTables: [],
      organizationScopedTables: ['memberships', 'roles', 'role_assignments'],
    }),
  );

  const staff = await withRequestContext(merchantContext('seed-store-us'), () =>
    repository.forStore('seed-store-us'),
  );

  assert.equal(staff.length, 1);
  assert.deepEqual(staff[0].roles, ['Store administrator', 'Organization owner']);
  assert.deepEqual(staff[0].roleLabels.map((role) => role.system), [true, true]);
});

/**
 * The falsifier: the store id the method is asked for is what the statement
 * binds. If the repository went back to trusting the adapter for a store
 * predicate memberships does not have, this would still see one organisation
 * and no store — and the first test would fail with it.
 */
test('asking for the other store binds that store, not the first one', async () => {
  const us = await issuedSql('seed-store-us');
  const india = await issuedSql('seed-store-in');

  assert.match(us.sql.replace(/[`"]/g, ''), /m\.store_id = \?/);
  assert.match(india.sql.replace(/[`"]/g, ''), /m\.store_id = \?/);
  assert.ok(us.parameters.includes('seed-store-us'));
  assert.ok(!us.parameters.includes('seed-store-in'));
  assert.ok(india.parameters.includes('seed-store-in'));
  assert.ok(!india.parameters.includes('seed-store-us'));
});
