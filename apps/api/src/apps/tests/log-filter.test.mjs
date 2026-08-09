/**
 * Apps · tests/log-filter.test.mjs
 * The Logs screen's filter, and the counts beside it.
 *
 * Two behaviours here are the difference between a log an author trusts and one
 * they stop opening:
 *
 *   An unrecognised filter narrows NOTHING. A stale link — a support reply from
 *   last month, a bookmark from before a type was renamed — must show the log
 *   rather than an empty screen, because an empty screen reads as "your app did
 *   nothing" and that is a different conversation entirely.
 *
 *   Counts come from the unfiltered window. A count computed after filtering
 *   would report "0 webhook" only once webhook was already selected, which
 *   cannot tell an author whether there were none or whether they are looking
 *   at the wrong tab.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countByType,
  filterLogs,
  LOG_TYPES,
} from '../../../dist/apps/domain/monitoring.js';

const log = (over = {}) => ({
  id: 'l1',
  appId: 'app-1',
  storeId: 'store-1',
  type: 'rest_request',
  method: 'GET',
  path: '/2026-01/catalog/products',
  status: 200,
  durationMs: 12,
  apiVersion: '2026-01',
  deprecation: null,
  at: new Date(0),
  ...over,
});

const LOGS = [
  log({ id: 'a', status: 200 }),
  log({ id: 'b', status: 422 }),
  log({ id: 'c', status: 500 }),
  log({ id: 'd', type: 'graphql_request', status: 200 }),
];

test('no filter shows everything', () => {
  assert.equal(filterLogs(LOGS, {}).length, 4);
  assert.equal(filterLogs(LOGS, { type: null, outcome: null }).length, 4);
});

test('an unrecognised filter narrows nothing rather than emptying the screen', () => {
  /**
   * A blank log reads as "your app did nothing", which is the wrong answer to
   * "I followed a link from a support thread".
   */
  assert.equal(filterLogs(LOGS, { type: 'nonsense' }).length, 4);
  assert.equal(filterLogs(LOGS, { outcome: 'catastrophe' }).length, 4);
});

test('filtering by type keeps only that type', () => {
  const shown = filterLogs(LOGS, { type: 'graphql_request' });
  assert.equal(shown.length, 1);
  assert.equal(shown[0].id, 'd');
});

test('the three outcomes split on who is at fault', () => {
  // 4xx is the app's own doing; 5xx is ours. An author needs to know which of
  // those two conversations they are about to have.
  assert.deepEqual(filterLogs(LOGS, { outcome: 'ok' }).map((l) => l.id), ['a', 'd']);
  assert.deepEqual(filterLogs(LOGS, { outcome: 'client_error' }).map((l) => l.id), ['b']);
  assert.deepEqual(filterLogs(LOGS, { outcome: 'server_error' }).map((l) => l.id), ['c']);
});

test('type and outcome narrow together', () => {
  assert.equal(filterLogs(LOGS, { type: 'rest_request', outcome: 'server_error' }).length, 1);
  assert.equal(filterLogs(LOGS, { type: 'graphql_request', outcome: 'server_error' }).length, 0);
});

test('every type is counted, including the ones at zero', () => {
  /**
   * A filter that omits its empty options makes an author think the platform
   * stopped recording a kind of call. Every declared type gets a number.
   */
  const counts = countByType(LOGS);
  for (const type of LOG_TYPES) {
    assert.equal(typeof counts[type], 'number', `${type} has no count`);
  }
  assert.equal(counts.rest_request, 3);
  assert.equal(counts.graphql_request, 1);
  assert.equal(counts.webhook, 0);
});

test('counting an empty window still answers for every type', () => {
  const counts = countByType([]);
  assert.equal(Object.keys(counts).length, LOG_TYPES.length);
  assert.equal(counts.rest_request, 0);
});
