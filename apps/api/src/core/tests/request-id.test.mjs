/**
 * Core · tests/request-id.test.mjs
 * A caller's name for its request is repeated only when it is a plain word.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { requestIdFrom } from '../../../dist/core/http/request-id.js';

test('a plain one is kept, so one name follows a request through several systems', () => {
  for (const sent of ['req-17', 'b1f0c9d2-3c1e-4f0a-9a57-0f4f7a3f2c11', '01JFZ8Q4T0XW2M', 'trace:4bf92f35.77', 'a'.repeat(64)]) {
    assert.equal(requestIdFrom(sent, 'ours'), sent);
  }
});

test('anything else is replaced by ours', () => {
  for (const sent of [
    '<img src=x onerror=1>', 'a b', 'a\nb', 'a"b', "a'b", '-rf', '', 'é', 'a'.repeat(65), ['a', 'b'], undefined, null,
  ]) assert.equal(requestIdFrom(sent, 'ours'), 'ours', JSON.stringify(sent));
  assert.match(requestIdFrom(undefined), /^[0-9a-f-]{36}$/);
});
