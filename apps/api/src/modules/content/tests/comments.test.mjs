/**
 * Content · tests/comments.test.mjs
 * Who may comment, what is stored, and what each moderation action does.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { CommentService } from '../../../../dist/modules/content/application/comment-service.js';
import {
  cleanCommentText,
  readCommentPolicy,
  moderated,
} from '../../../../dist/modules/content/domain/index.js';
import { commentIpHasher } from '../../../../dist/modules/content/infrastructure/index.js';

function setup(policy = 'moderated') {
  const rows = new Map();
  const timeline = [];
  const events = [];
  let ids = 0;
  const clock = { now: new Date('2026-12-23T10:00:00Z') };
  const service = new CommentService(
    {
      findById: async (id) => rows.get(id) ?? null,
      insert: async (row) => (rows.set(row.id, row), row),
      update: async (row) => (rows.set(row.id, row), row),
      remove: async (row) => rows.delete(row.id),
      publishedForPost: async (postId) =>
        [...rows.values()].filter((row) => row.postId === postId && row.status === 'published'),
      publishedCounts: async () => new Map(),
      recentFrom: async (postId, ipHash, since) =>
        [...rows.values()].filter(
          (row) => row.postId === postId && row.ipHash === ipHash && row.createdAt >= since,
        ),
    },
    { policyOf: async () => policy, policyForPost: async () => policy },
    {
      newId: () => `c${++ids}`,
      now: () => clock.now,
      recordTimeline: async (entry) => void timeline.push(entry),
      emit: async (type, payload) => void events.push({ type, payload }),
    },
  );
  return { service, rows, timeline, events, clock };
}

const INPUT = {
  postId: 'p1', blogId: 'b1', authorName: 'Ann', authorEmail: 'ann@example.com',
  body: 'Hello', ipHash: 'h1', userAgent: 'UA',
};

test('only the two open policies admit a comment; anything else is disabled', () => {
  assert.equal(readCommentPolicy('open'), 'open');
  assert.equal(readCommentPolicy('moderated'), 'moderated');
  for (const value of ['closed', 'disabled', 'Open', '', null, undefined]) {
    assert.equal(readCommentPolicy(value), 'disabled');
  }
});

test('the policy decides whether and how a comment is stored', async () => {
  const off = setup('disabled');
  assert.equal(await off.service.submit(INPUT), null);
  assert.equal(off.rows.size, 0);

  assert.equal((await setup('moderated').service.submit(INPUT)).status, 'pending');

  const open = setup('open');
  const comment = await open.service.submit(INPUT);
  assert.equal(comment.status, 'published');
  assert.ok(comment.publishedAt);
  assert.ok(open.events.some((event) => event.type === 'content.comment.published'));
});

test('a double click stores one comment, and the same words later are a new one', async () => {
  const { service, rows, clock } = setup();
  const first = await service.submit(INPUT);
  assert.equal((await service.submit(INPUT)).id, first.id);
  assert.equal(rows.size, 1);
  clock.now = new Date(clock.now.getTime() + 11 * 60_000);
  await service.submit(INPUT);
  assert.equal(rows.size, 2);
});

test('length limits and required fields hold in the service, not only in the form', async () => {
  const { service } = setup();
  await assert.rejects(service.submit({ ...INPUT, body: 'x'.repeat(5001) }), /5000/);
  await assert.rejects(service.submit({ ...INPUT, authorName: 'x'.repeat(101) }), /100/);
  await assert.rejects(service.submit({ ...INPUT, authorName: '\u202e ' }), /required/);
});

test('control and direction-override characters are removed; markup is kept as text', () => {
  assert.equal(cleanCommentText(' a\u0000\u202eb\r\nc <b> '), 'ab\nc <b>');
});

test('clearing the spam flag publishes only where nothing needs approval', async () => {
  for (const [policy, expected] of [['open', 'published'], ['moderated', 'pending']]) {
    const { service } = setup(policy);
    const { id } = await service.submit(INPUT);
    await service.moderate(id, 'spam');
    assert.equal((await service.moderate(id, 'not_spam')).status, expected, policy);
  }
  const { service } = setup();
  const { id } = await service.submit(INPUT);
  assert.equal((await service.moderate(id, 'not_spam')).status, 'pending');
});

test('every change is audited once, without quoting the visitor', async () => {
  const { service, timeline } = setup();
  const { id } = await service.submit(INPUT);
  await service.moderate(id, 'approve');
  await service.moderate(id, 'approve');
  assert.equal(timeline.length, 2);
  assert.ok(!JSON.stringify(timeline).includes('ann@example.com'));
});

test('hiding a published comment announces it, so the page cache is retired', async () => {
  const { service, events } = setup('open');
  const { id } = await service.submit(INPUT);
  await service.moderate(id, 'spam');
  assert.equal(events.at(-1).type, 'content.comment.hidden');
});

test('deleting erases who wrote it', async () => {
  const { service } = setup();
  const comment = await service.submit(INPUT);
  const gone = moderated(comment, 'delete', 'moderated', new Date());
  assert.deepEqual(
    [gone.status, gone.authorName, gone.authorEmail, gone.body, gone.ipHash, gone.userAgent],
    ['removed', '', '', '', null, null],
  );
});

test('a bulk action reports the ones that were already gone', async () => {
  const { service } = setup();
  const { id } = await service.submit(INPUT);
  assert.deepEqual(await service.moderateMany([id, 'missing', id], 'spam'), {
    succeeded: [id],
    failed: ['missing'],
  });
  await assert.rejects(service.moderateMany([], 'spam'), /at least one/);
});

test('the sender hash is keyed, stable, and different in every store', () => {
  const hash = commentIpHasher('secret-a');
  assert.equal(hash('s1', '203.0.113.7'), hash('s1', '203.0.113.7'));
  assert.notEqual(hash('s1', '203.0.113.7'), hash('s2', '203.0.113.7'));
  assert.notEqual(hash('s1', '203.0.113.7'), commentIpHasher('secret-b')('s1', '203.0.113.7'));
  assert.ok(!hash('s1', '203.0.113.7').includes('203'));
});

test('a decision taken on a stale screen is a conflict, not an overwrite', async () => {
  const { service, rows } = setup();
  const { id, version } = await service.submit(INPUT);
  await service.moderate(id, 'approve', version);
  await assert.rejects(service.moderate(id, 'spam', version), { name: 'StaleWriteError' });
  assert.equal(rows.get(id).status, 'published');
});
