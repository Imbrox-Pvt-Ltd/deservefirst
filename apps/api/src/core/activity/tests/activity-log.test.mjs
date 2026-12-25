/**
 * Core · activity/tests/activity-log.test.mjs
 * What a line of the log is made of: the kind of act, and names without values.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { activityActionOf, changedFields } from '../../../../dist/core/activity/index.js';

test('the act is read from the sentence, and never from a title in it', () => {
  for (const [message, action] of [
    ['page "How to get deleted" created', 'created'],
    ['page "Published" edited', 'updated'],
    ['page "A "quoted" deleted" unpublished', 'unpublished'],
    ['page "Copy" duplicated from "Published"', 'duplicated'],
    ['page "A" restored to version 3', 'restored'],
    ['page "A" scheduled to publish 2030-01-01', 'updated'],
    ['Refund policy published to the storefront', 'published'],
    ['Something nobody foresaw', 'updated'],
  ]) assert.equal(activityActionOf(message), action, message);
});

test('only names of fields are given, each once', () => {
  assert.deepEqual(changedFields([{ field: 'title', from: 'secret', to: 'b' }, { field: 'title' }, { field: 'custom.sub_title' }]), ['title', 'custom.sub_title']);
  assert.deepEqual(changedFields(JSON.stringify([{ field: 'a sentence with a secret in it' }, null, 4])), []);
  for (const broken of [null, '{', {}, 'x']) assert.deepEqual(changedFields(broken), []);
});
