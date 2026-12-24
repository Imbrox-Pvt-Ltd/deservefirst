/**
 * Storefront · tests/handle-in-path.test.mjs
 * A handle in any script, read out of a requested address once and safely.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { commentTargetOf, handleInPath, matchRoute, normaliseRedirectPath, properPath, sameEscapes } from '../../../dist/storefront/domain/index.js';

const sent = (path) => new URL(path, 'http://a.test').pathname;

test('an address in any script names its page, post, entry and list', () => {
  assert.deepEqual(matchRoute(sent('/pages/новости')), { pageType: 'page', handle: 'новости' });
  assert.deepEqual(matchRoute(sent('/pages/рецепты/борщ')), { pageType: 'metaobject', handle: 'борщ', parentHandle: 'рецепты' });
  assert.deepEqual(matchRoute(sent('/blogs/ブログ/東京-guide')), { pageType: 'article', handle: '東京-guide', parentHandle: 'ブログ' });
  assert.deepEqual(matchRoute(sent('/blogs/ブログ.atom')), { pageType: 'blog', handle: 'ブログ', format: 'atom' });
  const comments = commentTargetOf(sent('/blogs/ブログ/東京/comments'));
  assert.deepEqual([comments.blogHandle, comments.articleHandle, comments.articlePath], ['ブログ', '東京', sent('/blogs/ブログ/東京')]);
});

test('an old entry with a space in its handle is found at the address its list links to', () => {
  assert.deepEqual(matchRoute(sent('/pages/authors/Ada Upper Case')), { pageType: 'metaobject', handle: 'Ada Upper Case', parentHandle: 'authors' });
  assert.equal(properPath(sent('/pages/authors/Ada Upper Case')), null);
  assert.equal(matchRoute('/pages/authors/a%2Fb').handle, 'a%2Fb');
  assert.equal(matchRoute('/pages/a%20b').handle, 'a%20b');
});

test('an address already read is not read again', () => {
  const read = normaliseRedirectPath(sent('/pages/новости'));
  assert.equal(read, '/pages/новости');
  assert.equal(matchRoute(read).handle, 'новости');
});

test('what is malformed, encoded twice or hides something stays as it came', () => {
  for (const part of [
    '%D0', '%D0%9', '%E3%81', '%C0%AF', '%FF%FE', '%ED%A0%80', // cut off, overlong, no such letter, half a pair
    '%25D0%25BD', '%2F', '%2e%2e', '%00', '%0d%0a', '%5C', // twice, slash, dots, controls, backslash
    '%C2%80', '%C2%A0', '%E2%80%8D', '%E2%80%AE', '%E3%85%A4', '%EF%BB%BF', // unseen
  ]) {
    assert.equal(handleInPath(part), part);
    assert.equal(matchRoute(`/pages/${part}`).handle, part);
    assert.equal(matchRoute(`/pages/a${part}z`).handle, `a${part}z`);
  }
  assert.equal(handleInPath('%D0%BD%2F%D0%BD').toUpperCase(), 'Н%2FН');
  assert.equal(matchRoute('/pages/%D0%BD%2F%D0%BD').pageType, 'page');
});

test('another spelling of the same letters is sent to the one address', () => {
  const proper = sent('/pages/が');
  assert.equal(properPath(sent('/pages/か\u3099')), proper);
  assert.equal(properPath(proper), null);
  assert.equal(properPath(proper.toLowerCase()), null);
  assert.equal(sameEscapes(proper.toLowerCase()), proper);
  assert.equal(properPath(sent('/blogs/НОВОСТИ/й')), sent('/blogs/новости/й'));
  // A tag has a spelling of its own.
  assert.equal(properPath(sent('/blogs/news/tagged/НОВОЕ')), null);
});

test('plain addresses are left exactly as they were', () => {
  for (const path of ['/pages/About', '/pages/a%20b', '/pages/caf%65', '/blogs/news/tagged/%C3%A9t%C3%A9', '/products/%C3%A9t%C3%A9', '/collections/all/%C3%A9t%C3%A9']) {
    assert.equal(properPath(path), null, path);
  }
  assert.equal(matchRoute('/pages/About').handle, 'About');
  assert.equal(matchRoute('/products/%C3%A9t%C3%A9').handle, '%C3%A9t%C3%A9');
  assert.deepEqual(matchRoute('/blogs/news/tagged/%C3%A9t%C3%A9').tags, ['%C3%A9t%C3%A9']);
});
