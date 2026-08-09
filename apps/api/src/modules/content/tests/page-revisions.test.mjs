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
  };

  const toolkit = {
    newId: () => `id-${(nextId += 1)}`,
    slugify: (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
    disambiguate: (base) => base,
    recordTimeline: async () => {},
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
