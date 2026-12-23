/**
 * Storefront · tests/tag-address.test.mjs
 * A tag's address opens that tag and no other, in any script (**SF-5**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { handleize, matchRoute, tagNamed, tagSegment } from '../../../dist/storefront/domain/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';

const TAGS = [
  '日本語', 'が', 'العربية', 'हिन्दी', '한국어', 'Ελλάδα', 'C', 'C++', 'C#', 'c++ tips', '+', '++', '50% off', '50 off',
  'a/b', 'a b', 'a-b', 'A B', 'Linen care', 'linen-care', 'linen--care', 'Café', 'Đẹp', 'x?y=1', 'q#frag', '%2B', '100%', '😀', '.net', 'net',
];

test('every tag comes back from its own address, and no two share one', () => {
  const seen = new Map();
  for (const tag of TAGS) {
    const segment = tagSegment(tag, TAGS);
    assert.ok(!seen.has(segment), `${tag} and ${seen.get(segment)} share ${segment}`);
    seen.set(segment, tag);
    // As a request brings it: parsed as a URL, then matched as a route.
    const { pathname } = new URL(`https://x.test/blogs/news/tagged/${segment}`);
    const { tags } = matchRoute(pathname);
    assert.equal(tags.length, 1, tag);
    assert.equal(tagNamed(tags[0], TAGS), tag);
  }
});

test('ordinary tags keep the short address they had', () => {
  const tags = ['Linen care', 'Café', 'E-commerce', 'Summer 2026'];
  assert.deepEqual(tags.map((tag) => tagSegment(tag, tags)), ['linen-care', 'cafe', 'e-commerce', 'summer-2026']);
});

test('a link made before this still opens its tag', () => {
  assert.equal(tagNamed('c', ['C++']), 'C++');
  assert.equal(tagNamed('50-off', ['50% off']), '50% off');
  assert.equal(tagNamed('ep', ['Đẹp']), 'Đẹp');
  assert.equal(tagNamed('Linen%20Care', ['Linen care']), 'Linen care');
  assert.equal(tagNamed('nope', TAGS), undefined);
  assert.equal(tagNamed('%', ['Linen']), undefined, 'and a broken one is refused');
});

test('a theme that writes `handle` works in every script', () => {
  assert.equal(handleize('日本語 タグ'), '日本語-タグ');
  assert.equal(handleize('../../etc/passwd'), 'etc-passwd');
  for (const tag of ['日本語', 'العربية', '한국어']) assert.equal(tagNamed(encodeURIComponent(handleize(tag)), [tag]), tag);
});

test('the filter asks the blog once for the tags it has', async () => {
  let asked = 0;
  const blog = { url: '/fr-ca/blogs/news', get all_tags() { asked += 1; return Promise.resolve(['C', 'C++', '日本語']); } };
  const html = await createThemeEngine(defaultContext()).render(
    "{% for tag in tags %}{{ tag | blog_tag_url: blog }} {% endfor %}{{ 'x' | blog_tag_url: nil }}",
    { blog, tags: ['C', 'C++', '日本語'] },
  );
  assert.equal(html.trim(), '/fr-ca/blogs/news/tagged/c /fr-ca/blogs/news/tagged/C%2B%2B /fr-ca/blogs/news/tagged/%E6%97%A5%E6%9C%AC%E8%AA%9E');
  assert.ok(asked <= 1);
});
