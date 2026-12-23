/**
 * Storefront · tests/first-party-themes.test.mjs
 * What a visitor meets on a site using one of our own two themes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { siteOn } from './support/theme-site.mjs';

/** The text of the link with this class, and where it goes. */
const linkOf = (html, name) => {
  const found = new RegExp(`<a class="[^"]*${name}[^"]*"[^>]*href="([^"]*)"[^>]*>([\\s\\S]*?)</a>`).exec(html);
  return found && { href: found[1], text: found[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() };
};

test('the older post is the older one, on the newest, a middle and the oldest post', async () => {
  const { get } = siteOn('blog-theme');
  const [newest, middle, oldest] = await Promise.all(
    [16, 15, 14].map(async (day) => (await get(`/blogs/news/december-${day}`)).html),
  );
  const older = (html) => linkOf(html, 'article-nav__older');
  const newer = (html) => linkOf(html, 'article-nav__newer');

  assert.deepEqual(older(middle), { href: '/blogs/news/december-14', text: 'Older post December 14' });
  assert.deepEqual(newer(middle), { href: '/blogs/news/december-16', text: 'Newer post December 16' });
  assert.equal(newer(newest), null);
  assert.equal(older(newest).text, 'Older post December 15');
  assert.equal(older(oldest), null);
  assert.equal(newer(oldest).text, 'Newer post December 15');
});
