/**
 * Auth · tests/store-brand.test.mjs
 * What a brand takes, what it makes of it, and what an unreadable one is.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { EMPTY_BRAND, brandColorFrom, readStoreBrand, socialLinkFrom } from '@deservefirst/contracts';

import { applyBrandPatch, brandChanges, brandPatchFrom } from '../../../dist/auth/domain/store-brand.js';

test('a colour is written one way, and nothing else is a colour', () => {
  assert.deepEqual(['#1A7F5A', 'abc', ' #fff '].map(brandColorFrom), ['#1a7f5a', '#aabbcc', '#ffffff']);
  for (const wrong of ['', 'red', '#12345', '#1234567', 'url(x)', '#fff;}']) assert.equal(brandColorFrom(wrong), null, wrong);
});

test('a profile is on its own network', () => {
  assert.equal(socialLinkFrom('instagram', 'instagram.com/shop'), 'https://instagram.com/shop');
  assert.equal(socialLinkFrom('instagram', 'http://www.instagram.com/shop'), 'https://www.instagram.com/shop');
  for (const wrong of [
    'https://facebook.com/shop', 'https://notinstagram.com/a', 'https://instagram.com.evil.test/a',
    'https://instagram.com@evil.test/', 'javascript:alert(1)//instagram.com', 'https://evil.test\\instagram.com',
  ]) assert.equal(socialLinkFrom('instagram', wrong), null, wrong);
});

test('a change touches only what it names, and an empty text clears', () => {
  const first = applyBrandPatch(EMPTY_BRAND, brandPatchFrom({ slogan: 'Good', colors: { primary: '#000000' }, socialLinks: { tiktok: 'tiktok.com/@a' } }));
  const next = applyBrandPatch(first, brandPatchFrom({ slogan: ' ', socialLinks: { tiktok: null } }));
  assert.deepEqual([next.slogan, next.colors.primary, next.socialLinks], [null, '#000000', {}]);
  assert.deepEqual([...brandChanges(first, next)].sort(), ['slogan', 'socialLinks']);
  assert.deepEqual(brandChanges(next, next), []);
  assert.deepEqual(readStoreBrand(JSON.stringify(first)), first);
});

test('a stored brand that cannot be read is an empty one', () => {
  for (const stored of [null, '', '{', '[]', 7, { colors: 'x', socialLinks: { instagram: 'javascript:1' } }]) {
    assert.deepEqual(readStoreBrand(stored), EMPTY_BRAND);
  }
});
