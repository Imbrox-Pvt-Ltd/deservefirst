/**
 * Storefront · tests/own-scripts.test.mjs
 * A theme's own script files run under an enforced policy; nobody else's do.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { markOwnScripts } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';
import { POSTS, siteOn } from './support/theme-site.mjs';

const enforced = { csp: { enabled: true, enforce: true } };
const policyNonce = ({ headers }) => /'nonce-([\w-]+)'/.exec(headers['content-security-policy'])?.[1];
const scripts = (html) => [...html.matchAll(/<script\b[^>]*\bsrc=[^>]*>/g)].map(([tag]) => tag);

test('Folio’s script carries the nonce of its own page, cached or not', async () => {
  const { get } = siteOn('blog-theme', { options: { ...enforced, pageCache: new MemoryPageCache() } });
  const seen = [];
  for (let visit = 0; visit < 3; visit += 1) {
    const page = await get('/blogs/news');
    const nonce = policyNonce(page);
    assert.ok(nonce);
    assert.deepEqual(scripts(page.html).map((tag) => tag.includes(` nonce="${nonce}"`)), [true]);
    assert.doesNotMatch(page.html, /df-nonce-/);
    seen.push(nonce);
  }
  assert.equal(new Set(seen).size, 3, 'no two visitors share one');
});

const foreignTheme = (layout) =>
  new InMemoryThemeSource({
    'layout/theme.liquid': `<html><head>${layout}</head><body>{{ content_for_layout }}</body></html>`,
    'templates/article.liquid': '{{ article.title }}{{ article.content }}',
    'templates/index.liquid': '{{ settings.x }}',
  });

test('a theme that never heard of nonces has its own files marked, and only those', async () => {
  const typed = `<script src="{{ 'theme.js' | asset_url }}"></script><script src="https://shop.test/assets/theme.js?v=v_1"></script>`;
  const site = siteOn(
    foreignTheme(
      `<script src="{{ 'theme.js' | asset_url }}" defer="defer"></script>{{ 'own.js' | asset_url | script_tag }}` +
        `{{ 'https://evil.test/x.js' | script_tag }}<script src="https://evil.test/y.js"></script>`,
    ),
    { posts: [{ ...POSTS[0], title: typed, body: typed }], options: enforced },
  );
  const page = await site.get('/blogs/news/december-16');
  const nonce = policyNonce(page);
  const marked = scripts(page.html).filter((tag) => tag.includes('nonce='));
  assert.equal(marked.length, 2);
  assert.ok(marked.every((tag) => tag.includes(`nonce="${nonce}"`)));
  assert.match(marked[0], /assets\/theme\.js/);
  assert.match(marked[1], /assets\/own\.js/);
  // Two of the theme's from elsewhere, and four somebody typed into a post.
  assert.equal(scripts(page.html).length, 8);
});

test('only a literal file name in an otherwise plain tag is recognised', () => {
  const same = (tag) => assert.equal(markOwnScripts(tag), tag);
  assert.match(markOwnScripts(`<script async src='{{- "a.js" | asset_url -}}'>`), /^<script\{% if .* async src=/);
  same(`<script src="{{ settings.file | asset_url }}">`);
  same(`<script src="{{ 'a.js' | asset_url }}{{ settings.more }}">`);
  same(`<script src="{{ 'a.js' | asset_url }}" id="{{ settings.id }}">`);
  same(`<script src="{{ 'a.js' | asset_url }}" nonce="{{ content_security_policy_nonce }}">`);
  same(`<script nonce="x" src="{{ 'a.js' | asset_url }}">`);
  same('<script>alert(1)</script>');
  same(`<script src="{{ 'https://evil.test/a.js' | asset_url }}">`);
});
