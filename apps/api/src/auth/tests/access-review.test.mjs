/**
 * auth · tests/access-review.test.mjs
 * Ending several accesses at once: one that fails keeps none of the others in.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AccessReviewService } from '../../../dist/auth/application/access-review-service.js';

const waiting = ['person', 'app', 'partner', 'address'].map((kind) => ({
  kind, id: `the-${kind}`, name: kind, email: null, roles: [], storeNames: ['Shop'], storeId: 's', subjectId: '',
}));

test('an app that cannot be uninstalled is told, and the others are ended all the same', async () => {
  const ended = [];
  const audited = [];
  const end = (entry) => ended.push(entry.kind) > 0;
  const review = new AccessReviewService({
    waitingFor: async () => waiting,
    endPerson: async (_reviewer, entry) => end(entry),
    endAddress: async (entry) => end(entry),
    endPartner: async () => void ended.push('partner'),
    uninstall: async () => { throw new Error('billing does not answer'); },
    audit: async ({ metadata }) => void audited.push(metadata.kind),
  });

  await assert.rejects(review.decide('owner', waiting.map(({ id }) => id), false), /billing does not answer/);
  assert.deepEqual(ended, ['person', 'partner', 'address']);
  assert.deepEqual(audited, ended);
});
