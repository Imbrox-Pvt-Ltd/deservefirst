/**
 * Content · tests/page-revisions.test.mjs
 * Saved versions of a page, and what restoring one may and may not touch.
 *
 * Batch 16 shipped History and said what it was not: a record of what changed,
 * with no copy of the wording, so nothing could be restored. These are the
 * rules of the table that fixed that.
 *
 * Three are worth pinning above the rest. A restore brings back the title and
 * body and **nothing else** — not the handle, because every link to the page
 * would move with it, and not the status, because restoring last month's
 * wording must not republish a page the merchant has since taken down. A
 * restore is itself versioned, which is what makes the button safe to press:
 * the state you left is still there. And a save that changed nothing writes no
 * version, because a list of identical rows is a list nobody reads.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PageRevisionNotFoundError,
  PageService,
} from '../../../../dist/modules/content/application/index.js';

/** Everybody who writes says whether they may publish. */
const PUBLISHER = { userId: null, canPublish: true };

/** An in-memory page store and version store, so the rules are tested, not the SQL. */
const build = () => {
  const page = {
    id: 'p1',
    handle: 'about',
    title: 'About us',
    body: '<p>First</p>',
    status: 'published',
    templateSuffix: null,
    publishedAt: new Date('2026-01-01'),
    scheduledAt: null,
    version: 4,
  };
  const rows = [];
  let nextId = 0;
  const frozen = { remaining: 0, page: null };
  /** How many writes actually landed — the mechanism, not just the outcome. */
  const writes = { count: 0 };

  const repository = {
    findById: async (id) => (id === page.id ? { ...page } : null),
    takenHandles: async () => [],
    insert: async (record) => {
      Object.assign(page, record);
      return { ...page };
    },
    update: async (next, expectedVersion) => {
      if (expectedVersion !== page.version) {
        // The name the REAL repository throws — see `base-entity.ts`. The double
        // said `OptimisticLockError`, which no code anywhere raises, so a test
        // could not have caught anything that switches on it.
        const error = new Error('stale');
        error.name = 'StaleWriteError';
        throw error;
      }
      Object.assign(page, next);
      writes.count += 1;
      return { ...page };
    },
    list: async () => ({ nodes: [], pageInfo: {} }),
    /**
     * Normally answers honestly. `snapshotDue(n)` freezes what the NEXT n
     * callers see, so two publishers can both have read before either wrote —
     * the only faithful way to test a claim.
     */
    dueForPublish: async (at) => {
      if (frozen.remaining > 0) {
        frozen.remaining -= 1;
        return [{ ...frozen.page }];
      }
      return page.status === 'draft' && page.scheduledAt && page.scheduledAt <= at
        ? [{ ...page }]
        : [];
    },
  };

  const toolkit = {
    newId: () => `id-${(nextId += 1)}`,
    slugify: (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    disambiguate: (base) => base,
    recordTimeline: async () => {},
    // `setStatus` announces publication for the sitemap to hear.
    emit: async () => {},
    now: () => new Date('2026-08-09T00:00:00Z'),
  };

  const revisions = {
    append: async (revision) => {
      rows.unshift({ ...revision, id: `rev-${rows.length + 1}`, createdAt: '2026-08-09T00:00:00.000Z' });
    },
    list: async (pageId) => rows.filter((row) => row.pageId === pageId),
    find: async (pageId, revisionId) =>
      rows.find((row) => row.pageId === pageId && row.id === revisionId) ?? null,
  };

  const service = new PageService(
    repository,
    toolkit,
    undefined,
    undefined,
    () => new Date('2026-08-09T00:00:00Z'),
    revisions,
    async () => 'Dev User',
  );

  return {
    service,
    page,
    rows,
    writes,
    snapshotDue: (times) => {
      frozen.remaining = times;
      frozen.page = { ...page };
    },
  };
};

test('a save keeps a copy of the title and body, with who saved it', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);

  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, '<p>Second</p>');
  assert.equal(rows[0].reason, 'saved');
  assert.equal(rows[0].authorName, 'Dev User');
});

test('a save that changed neither title nor body writes no version', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>First</p>' }, 'u1', PUBLISHER);
  assert.equal(rows.length, 0, 'an unchanged save must not fill the list with identical rows');
});

test('restoring brings back that version’s title and body', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);
  const first = rows[0];

  await service.update('p1', 5, { title: 'About us', body: '<p>Third</p>' }, 'u1', PUBLISHER);
  assert.equal(page.body, '<p>Third</p>');

  await service.restoreRevision('p1', first.id, 'u1', PUBLISHER);
  assert.equal(page.body, '<p>Second</p>');
});

test('restoring does NOT move the page’s address or change who can see it', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);
  const revision = rows[0];

  // The page is renamed and unpublished after that version was saved.
  await service.update('p1', 5, { handle: 'about-us-2026' }, 'u1', PUBLISHER);
  const movedTo = page.handle;
  page.status = 'draft';

  await service.restoreRevision('p1', revision.id, 'u1', PUBLISHER);

  assert.equal(page.handle, movedTo, 'a restore that moved the URL would break every link to it');
  assert.equal(page.status, 'draft', 'a restore must not republish a page the merchant took down');
});

test('the restore is itself a version, so the state being left can be returned to', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);
  const second = rows[0];
  await service.update('p1', 5, { title: 'About us', body: '<p>Third</p>' }, 'u1', PUBLISHER);
  const third = rows[0];

  await service.restoreRevision('p1', second.id, 'u1', PUBLISHER);

  assert.equal(rows[0].reason, 'restored');
  assert.equal(rows[0].restoredFromVersion, second.pageVersion);

  // …and the version we walked away from is still restorable.
  await service.restoreRevision('p1', third.id, 'u1', PUBLISHER);
  assert.equal(page.body, '<p>Third</p>');
});

test('a version id from another page cannot be restored onto this one', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);
  rows[0].pageId = 'someone-elses-page';

  await assert.rejects(
    () => service.restoreRevision('p1', rows[0].id, 'u1', PUBLISHER),
    (error) => error instanceof PageRevisionNotFoundError && error.status === 404,
  );
});

test('a page whose versions cannot be written still saves', async () => {
  const { service, page } = build();
  const broken = new PageService(
    {
      findById: async () => ({ ...page }),
      takenHandles: async () => [],
      update: async (next) => ({ ...next }),
      insert: async (record) => record,
      list: async () => ({ nodes: [], pageInfo: {} }),
      dueForPublish: async () => [],
    },
    { newId: () => 'x', slugify: (v) => v, disambiguate: (v) => v, recordTimeline: async () => {}, emit: async () => {} },
    undefined,
    undefined,
    () => new Date('2026-08-09T00:00:00Z'),
    {
      append: async () => {
        throw new Error('version store is down');
      },
      list: async () => [],
      find: async () => null,
    },
  );

  // Losing a version entry is a gap in a history. Refusing the save would lose
  // the merchant's work, which is the larger harm by a distance.
  const saved = await broken.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1', PUBLISHER);
  assert.equal(saved.body, '<p>Second</p>');
});

// ------------------------------------------------------- publishing on a promise

test('a page can be promised to a future moment', async () => {
  const { service, page } = build();
  page.status = 'draft';

  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'), PUBLISHER);
  assert.equal(page.scheduledAt.toISOString(), '2027-01-01T09:00:00.000Z');
  assert.equal(page.status, 'draft', 'promising must not publish it now');
});

test('a moment that has already passed is refused', async () => {
  /**
   * Either a typo or an intent to publish now — and the second is a button
   * that already exists. Accepting it would publish on the next tick, seconds
   * later, which reads as the platform ignoring the date.
   */
  const { service, page } = build();
  // A draft, so the refusal under test is the one about the moment rather than
  // the one about being published already.
  page.status = 'draft';

  await assert.rejects(
    () => service.schedule('p1', 4, new Date('2020-01-01T00:00:00Z'), PUBLISHER),
    (error) => /already passed/.test(error.message),
  );
});

test('a published page cannot also be waiting to publish', async () => {
  /**
   * Defended twice on purpose, and this asserts the OUTER one. The service
   * refuses with an explanation a merchant can act on; the domain invariant
   * refuses the combination outright, so removing the service check still
   * refuses — with a message written for a developer. Asserting the service's
   * own sentence is what keeps the merchant-facing half honest.
   */
  const { service } = build();
  await assert.rejects(
    () => service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'), PUBLISHER),
    (error) => /nothing left to schedule/.test(error.message),
  );
});

test('publishing clears the promise in the same write', async () => {
  /**
   * Two writes would leave a window where a page is published and still due,
   * and a scheduler running in that window publishes it again.
   */
  const { service, page } = build();
  page.status = 'draft';
  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'), PUBLISHER);

  await service.setStatus('p1', page.version, 'published', PUBLISHER);
  assert.equal(page.status, 'published');
  assert.equal(page.scheduledAt, null);
});

test('publishDue publishes what is due and nothing else', async () => {
  const { service, page } = build();
  page.status = 'draft';
  page.scheduledAt = new Date('2026-08-01T09:00:00Z');

  const published = await service.publishDue();
  assert.equal(published.length, 1);
  assert.equal(page.status, 'published');
  assert.equal(page.scheduledAt, null, 'a published page carries no stale promise');
});

test('null cancels the promise', async () => {
  const { service, page } = build();
  page.status = 'draft';
  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'), PUBLISHER);

  await service.schedule('p1', page.version, null, PUBLISHER);
  assert.equal(page.scheduledAt, null);
});

// ------------------------------------------- two schedulers, one due page

/**
 * The race Batch 21 named as a risk, tested rather than assumed.
 *
 * `update` carries `AND version = expectedVersion`, so when two API processes
 * both find the same due page and both try to publish it, exactly one write
 * affects a row. That is what makes a second node safe WITHOUT a transaction or
 * `FOR UPDATE SKIP LOCKED` — the row is claimed by the predicate, and the loser
 * simply finds nothing to update.
 */
test('two schedulers reaching the same due page publish it once', async () => {
  const { service, page, snapshotDue, writes } = build();
  page.status = 'draft';
  page.scheduledAt = new Date('2026-08-01T09:00:00Z');

  /**
   * BOTH read before either writes — which is the real race and the only
   * version of it worth testing.
   *
   * Simply calling `publishDue()` twice does not reproduce it: the first
   * finishes and the second's own SELECT then finds nothing due, so the test
   * passes with every guard removed. Freezing the snapshot makes both callers
   * act on the draft exactly as two API processes would, each having run its
   * own query a moment before the other's write landed.
   */
  snapshotDue(2);

  const [first, second] = await Promise.all([service.publishDue(), service.publishDue()]);

  assert.equal(first.length + second.length, 1, 'one of the two must find the row already claimed');
  /**
   * The mechanism, asserted directly. Counting published results alone would
   * pass even if the claim were removed and a second write landed on an
   * already-published page — this counts the WRITES.
   */
  assert.equal(writes.count, 1, 'exactly one write may land on a claimed row');
  assert.equal(page.status, 'published');
  assert.equal(page.scheduledAt, null);
});

test('a stale write during scheduled publishing is not reported as a failure', async () => {
  /**
   * It is the claim working. Logging it as an error fills an operator's log
   * with alarming lines describing the mechanism doing its job, which is how
   * people learn to ignore logs.
   */
  const { service, page, snapshotDue } = build();
  page.status = 'draft';
  page.scheduledAt = new Date('2026-08-01T09:00:00Z');
  snapshotDue(2);

  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args.join(' '));
  try {
    await Promise.all([service.publishDue(), service.publishDue()]);
  } finally {
    console.warn = originalWarn;
  }

  assert.equal(
    warnings.filter((line) => line.includes('could not publish')).length,
    0,
    'losing the claim is expected under contention, not an error',
  );
});
