/**
 * Storefront · tests/first-party-themes.test.mjs
 * What a visitor meets on a site using one of our own two themes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveCompatMap } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';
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

// ---------------------------------------------------- nobody else's names

const COMPAT = resolveCompatMap(
  JSON.parse(readFileSync(join(import.meta.dirname, '../config/theme-compat.json'), 'utf8')),
  'ours',
);
const foreign = { options: { themeGlobal: COMPAT.globalObject, sectionIdPrefix: COMPAT.sectionWrapper.idPrefix } };
const PATHS = [
  '/', '/blogs/news', '/blogs/news/december-15', '/pages/about', '/pages/contact', '/search', '/collections', '/cart', '/nothing',
];

for (const name of ['blog-theme', 'seed-theme']) {
  test(`${name}: no page names another platform`, async () => {
    const { get, store } = siteOn(name, foreign);
    const names = [COMPAT.globalObject.name, COMPAT.sectionWrapper.className, 'magento', 'wordpress', 'woocommerce'];
    const pages = await Promise.all(PATHS.map(async (path) => [path, (await get(path)).html]));
    store.closed = true;
    pages.push(['closed', (await get('/')).html]);
    for (const [path, html] of pages) {
      for (const wanted of names) assert.doesNotMatch(html, new RegExp(wanted, 'i'), `${path}: ${wanted}`);
    }
  });
}

test('a theme written elsewhere still finds the names it asks for, and only those', async () => {
  const theme = (script) =>
    new InMemoryThemeSource({
      'layout/theme.liquid': '<html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}</body></html>',
      'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
      'sections/a.liquid': '<p>Hi</p>',
      'assets/theme.js': script,
    });
  const home = async (script) => (await siteOn(theme(script), foreign).get('/')).html;
  const { name } = COMPAT.globalObject;
  const { className } = COMPAT.sectionWrapper;

  const both = await home(`if (${name}.designMode) document.querySelector('.${className}')`);
  assert.match(both, new RegExp(`window\\.?\\[?.*${name}`));
  assert.match(both, new RegExp(`class="${className}"`));

  const styled = await home(`document.querySelector('.${className}')`);
  assert.match(styled, new RegExp(`class="${className}"`));
  assert.doesNotMatch(styled, new RegExp(`\\b${name}\\b`));

  assert.match(await home('1'), /<div id="section-a">/);
});
