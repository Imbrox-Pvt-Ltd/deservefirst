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

  const repository = {
    findById: async (id) => (id === page.id ? { ...page } : null),
    takenHandles: async () => [],
    insert: async (record) => {
      Object.assign(page, record);
      return { ...page };
    },
    update: async (next, expectedVersion) => {
      if (expectedVersion !== page.version) {
        const error = new Error('stale');
        error.name = 'OptimisticLockError';
        throw error;
      }
      Object.assign(page, next);
      return { ...page };
    },
    list: async () => ({ nodes: [], pageInfo: {} }),
    dueForPublish: async (at) =>
      page.status === 'draft' && page.scheduledAt && page.scheduledAt <= at ? [{ ...page }] : [],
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

  return { service, page, rows };
};

test('a save keeps a copy of the title and body, with who saved it', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');

  assert.equal(rows.length, 1);
  assert.equal(rows[0].body, '<p>Second</p>');
  assert.equal(rows[0].reason, 'saved');
  assert.equal(rows[0].authorName, 'Dev User');
});

test('a save that changed neither title nor body writes no version', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>First</p>' }, 'u1');
  assert.equal(rows.length, 0, 'an unchanged save must not fill the list with identical rows');
});

test('restoring brings back that version’s title and body', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');
  const first = rows[0];

  await service.update('p1', 5, { title: 'About us', body: '<p>Third</p>' }, 'u1');
  assert.equal(page.body, '<p>Third</p>');

  await service.restoreRevision('p1', first.id, 'u1');
  assert.equal(page.body, '<p>Second</p>');
});

test('restoring does NOT move the page’s address or change who can see it', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');
  const revision = rows[0];

  // The page is renamed and unpublished after that version was saved.
  await service.update('p1', 5, { handle: 'about-us-2026' }, 'u1');
  const movedTo = page.handle;
  page.status = 'draft';

  await service.restoreRevision('p1', revision.id, 'u1');

  assert.equal(page.handle, movedTo, 'a restore that moved the URL would break every link to it');
  assert.equal(page.status, 'draft', 'a restore must not republish a page the merchant took down');
});

test('the restore is itself a version, so the state being left can be returned to', async () => {
  const { service, page, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');
  const second = rows[0];
  await service.update('p1', 5, { title: 'About us', body: '<p>Third</p>' }, 'u1');
  const third = rows[0];

  await service.restoreRevision('p1', second.id, 'u1');

  assert.equal(rows[0].reason, 'restored');
  assert.equal(rows[0].restoredFromVersion, second.pageVersion);

  // …and the version we walked away from is still restorable.
  await service.restoreRevision('p1', third.id, 'u1');
  assert.equal(page.body, '<p>Third</p>');
});

test('a version id from another page cannot be restored onto this one', async () => {
  const { service, rows } = build();
  await service.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');
  rows[0].pageId = 'someone-elses-page';

  await assert.rejects(
    () => service.restoreRevision('p1', rows[0].id, 'u1'),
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
    { newId: () => 'x', slugify: (v) => v, disambiguate: (v) => v, recordTimeline: async () => {} },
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
  const saved = await broken.update('p1', 4, { title: 'About us', body: '<p>Second</p>' }, 'u1');
  assert.equal(saved.body, '<p>Second</p>');
});

// ------------------------------------------------------- publishing on a promise

test('a page can be promised to a future moment', async () => {
  const { service, page } = build();
  page.status = 'draft';

  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'));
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
    () => service.schedule('p1', 4, new Date('2020-01-01T00:00:00Z')),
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
    () => service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z')),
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
  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'));

  await service.setStatus('p1', page.version, 'published');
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
  await service.schedule('p1', 4, new Date('2027-01-01T09:00:00Z'));

  await service.schedule('p1', page.version, null);
  assert.equal(page.scheduledAt, null);
});
