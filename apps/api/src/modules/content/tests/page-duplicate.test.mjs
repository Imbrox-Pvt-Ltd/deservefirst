/**
 * Content · tests/page-duplicate.test.mjs
 * Copying a page, and what a copy must not inherit.
 *
 * The interesting part of a duplicate is not the copying — it is the two things
 * that must NOT come across. A copy that arrived published puts a second,
 * near-identical page on the storefront the moment it is made, and two pages
 * with the same content compete with each other in search. A copy that kept the
 * original's handle could not be saved at all.
 *
 * Both are the kind of defect that looks fine in a screenshot and is only
 * visible on the live storefront a day later.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { PageService } from '../../../../dist/modules/content/application/index.js';
import { EMPTY_SEO } from '../../../../dist/core/entity-toolkit/index.js';

/** One store's pages, in memory. */
class FakePages {
  constructor(rows = []) {
    this.rows = rows;
  }

  async findById(id) {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async takenHandles(prefix) {
    return new Set(this.rows.filter((row) => row.handle.startsWith(prefix)).map((r) => r.handle));
  }

  async insert(page) {
    this.rows.push(page);
    return page;
  }

  async update(page) {
    const at = this.rows.findIndex((row) => row.id === page.id);
    this.rows[at] = page;
    return page;
  }
}

class FakeSeo {
  constructor(entries = new Map()) {
    this.entries = entries;
  }
  async get(ownerId) {
    return this.entries.get(ownerId) ?? EMPTY_SEO;
  }
  async put(ownerId, fields) {
    this.entries.set(ownerId, fields);
  }
}

let counter = 0;
const toolkit = {
  slugify: (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
  disambiguate: (base, taken) => {
    if (!taken.has(base)) return base;
    for (let n = 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
  },
  recordTimeline: async () => {},
  emit: async () => {},
  newId: () => `p${++counter}`,
  now: () => new Date(0),
};

const original = {
  id: 'p0',
  handle: 'summer-sale',
  title: 'Summer sale',
  body: '<p>Everything half price</p>',
  status: 'published',
  templateSuffix: null,
  publishedAt: new Date(0),
  version: 3,
};

test('a copy carries the content and is never published', async () => {
  const pages = new FakePages([{ ...original }]);
  const service = new PageService(pages, toolkit);

  const copy = await service.duplicate('p0');

  assert.equal(copy.body, original.body, 'the content is the point of a duplicate');
  assert.equal(copy.status, 'draft');
  assert.equal(copy.publishedAt, null, 'a draft has no publication date to inherit');
  assert.notEqual(copy.id, original.id);
});

test('the copy gets its own address', async () => {
  // Two pages cannot share a handle, and the storefront resolves by it.
  const pages = new FakePages([{ ...original }]);
  const service = new PageService(pages, toolkit);

  const copy = await service.duplicate('p0');
  assert.notEqual(copy.handle, original.handle);
  assert.equal(pages.rows.length, 2);
});

test('the search listing comes with it when there is one', async () => {
  const seo = new FakeSeo(
    new Map([['p0', { ...EMPTY_SEO, title: 'Half price everything', noIndex: false }]]),
  );
  const service = new PageService(new FakePages([{ ...original }]), toolkit, seo);

  const copy = await service.duplicate('p0');
  assert.equal((await seo.get(copy.id)).title, 'Half price everything');
});

test('a page with no listing does not gain an empty one', async () => {
  /**
   * Most pages have no row at all. Writing one per copy would fill the table
   * with rows that say nothing and make "has a listing" untrue as a question.
   */
  const seo = new FakeSeo();
  const service = new PageService(new FakePages([{ ...original }]), toolkit, seo);

  const copy = await service.duplicate('p0');
  assert.equal(seo.entries.has(copy.id), false);
});

test('duplicating a page that is not there is refused', async () => {
  const service = new PageService(new FakePages([]), toolkit);
  await assert.rejects(() => service.duplicate('nope'));
});
