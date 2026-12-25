/**
 * auth · tests/access-review.test.mjs
 * Ending several accesses at once: one that fails keeps none of the others in.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AccessReviewService } from '../../../dist/auth/application/access-review-service.js';

const waiting = ['person', 'app', 'partner', 'address'].map((kind) => ({
  kind, id: `the-${kind}`, name: kind, email: null, roles: [], storeNames: ['Shop'], storeId: 's', organizationId: 'o', subjectId: '',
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

  await assert.rejects(review.decide('owner', waiting.map(({ id }) => id), false, async () => null), /billing does not answer/);
  assert.deepEqual(ended, ['person', 'partner', 'address']);
  assert.deepEqual(audited, ended);
});

test('an organization that keeps the session out shows it nothing and lets it decide nothing', async () => {
  const both = [...waiting, { ...waiting[0], id: 'elsewhere', organizationId: 'open' }];
  const done = [];
  const rule = new Error('two-step sign-in');
  const refuses = async (organizationId) => (organizationId === 'o' ? rule : null);
  const review = new AccessReviewService({
    waitingFor: async () => both,
    letBackIn: async (_reviewer, ids) => { done.push(...ids); return both.filter(({ id }) => ids.includes(id)); },
    endPerson: async (_reviewer, entry) => done.push(entry.id) > 0,
    audit: async () => {},
  });
  assert.deepEqual((await review.list('owner', refuses)).map(({ id }) => id), ['elsewhere']);
  assert.ok((await review.list('owner', refuses)).every((entry) => !('organizationId' in entry)));
  assert.equal(await review.isWaiting('owner', async () => rule), false);
  for (const allow of [true, false]) {
    await assert.rejects(review.decide('owner', ['the-person', 'elsewhere'], allow, refuses), rule);
  }
  assert.deepEqual(done, [], 'nothing of a mixed list either');
  assert.deepEqual(await review.decide('owner', ['elsewhere', 'made-up'], true, refuses), { decided: 1 });
  assert.deepEqual(done, ['elsewhere'], 'and only what was judged');
});
