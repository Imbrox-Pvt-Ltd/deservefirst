/**
 * Core · http/tests/error-status.test.mjs
 * A refusal is the caller's to fix; anything unexplained is ours.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { errorStatusOf } from '../../../../dist/core/http/index.js';

test('our own status wins, the framework is believed about the request, nobody else is', () => {
  assert.equal(errorStatusOf({ status: 409, statusCode: 400, code: 'FST_ERR_X' }), 409);
  assert.equal(errorStatusOf({ statusCode: 415, code: 'FST_ERR_CTP_INVALID_MEDIA_TYPE' }), 415);
  assert.equal(errorStatusOf({ statusCode: 503, code: 'FST_ERR_X' }), 500);
  assert.equal(errorStatusOf({ statusCode: 404, code: 'ENOENT' }), 500);
  for (const nothing of [null, undefined, 'text', new Error('x')]) assert.equal(errorStatusOf(nothing), 500);
});
