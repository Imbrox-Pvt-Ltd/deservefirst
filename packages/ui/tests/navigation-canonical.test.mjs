/**
 * UI · tests/navigation-canonical.test.mjs
 * A module cannot un-move a path that has moved.
 *
 * This is the runtime half of `canonical-content-urls`. The fitness rule reads
 * source and cannot see a module compiled before the move, or one somebody else
 * wrote — and a contributed nav entry OVERWRITES the core one, so either would
 * silently put the rail back on the old path.
 *
 * That is not hypothetical: it is exactly how Batch 02 failed its first review.
 * Source and CI were canonical while the running admin still pointed at
 * `/store/:handle/blogs`, and because middleware redirects, clicking the item
 * still "worked" — it just never matched the URL it landed on, so nothing
 * showed as selected.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { composeNavigation } from '../dist/navigation.js';

const ALL = new Set(['content.read', 'store.read', 'orders.read', 'catalog.read']);

/** Every item and child in one flat list, for asking about paths. */
const flatten = (sections) =>
  sections.flatMap((section) =>
    section.items.flatMap((item) => [item, ...(item.children ?? [])]),
  );

const find = (sections, id) => flatten(sections).find((item) => item.id === id);

test('a contribution naming a moved path is canonicalised, not obeyed', () => {
  const composed = composeNavigation(
    'acme-us',
    [
      {
        section: 'primary',
        parentId: 'content',
        position: 43,
        item: { id: 'menus', label: 'Menus', path: '/store/acme-us/navigation' },
      },
      {
        section: 'primary',
        parentId: 'content',
        position: 44,
        item: { id: 'blog-posts', label: 'Blog posts', path: '/store/acme-us/blogs' },
      },
    ],
    ALL,
  );

  assert.equal(find(composed, 'menus').path, '/store/acme-us/content/menus');
  assert.equal(find(composed, 'blog-posts').path, '/store/acme-us/content/articles');
});

test('the suffix survives canonicalisation', () => {
  // A contribution deep-linking into a moved section keeps its tail.
  const composed = composeNavigation(
    'acme-us',
    [
      {
        section: 'primary',
        parentId: 'content',
        position: 45,
        // A fresh id: `drafts` already exists under Orders, and reusing it
        // finds that one instead — which is what this test caught first time.
        item: {
          id: 'article-drafts',
          label: 'Drafts',
          path: '/store/acme-us/blogs/drafts',
          permission: 'content.read',
        },
      },
    ],
    ALL,
  );

  assert.equal(find(composed, 'article-drafts').path, '/store/acme-us/content/articles/drafts');
});

test('paths that did not move are left exactly alone', () => {
  const composed = composeNavigation(
    'acme-us',
    [
      {
        section: 'primary',
        parentId: 'content',
        position: 46,
        item: { id: 'metaobjects', label: 'Metaobjects', path: '/store/acme-us/content/metaobjects' },
      },
    ],
    ALL,
  );

  assert.equal(find(composed, 'metaobjects').path, '/store/acme-us/content/metaobjects');
});

test('a store whose handle looks like a moved segment is not rewritten', () => {
  /**
   * The match is on the segment AFTER the handle. Without that, a merchant
   * unlucky enough to call their store `blogs` would have their whole admin
   * rewritten out from under them.
   */
  const composed = composeNavigation(
    'blogs',
    [
      {
        section: 'primary',
        parentId: 'content',
        position: 47,
        item: { id: 'metaobjects', label: 'Metaobjects', path: '/store/blogs/content/metaobjects' },
      },
    ],
    ALL,
  );

  assert.equal(find(composed, 'metaobjects').path, '/store/blogs/content/metaobjects');
});

test('the core navigation is canonical to begin with', () => {
  const composed = composeNavigation('acme-us', [], ALL);

  assert.equal(find(composed, 'menus').path, '/store/acme-us/content/menus');
  assert.equal(find(composed, 'blog-posts').path, '/store/acme-us/content/articles');

  // Nothing anywhere in the rail still names a moved segment.
  for (const item of flatten(composed)) {
    assert.ok(!/\/store\/[^/]+\/(blogs|navigation|preferences)(\/|$)/.test(item.path), item.path);
  }
});
