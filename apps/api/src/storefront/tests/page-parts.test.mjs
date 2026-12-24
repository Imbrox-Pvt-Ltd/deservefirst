/**
 * Storefront · tests/page-parts.test.mjs
 * What a finished page says about itself is read once, however it is written.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withTitleFallback, withWholeAddresses } from '../../../dist/storefront/application/index.js';
import { partsOf, withHeadFallbacks, withoutComments } from '../../../dist/storefront/domain/index.js';

const facts = {
  title: 'T', description: 'D', canonical: 'https://a.test/x', shopName: 'S', openGraphType: 'website',
  structuredData: [{ '@type': 'WebPage', name: 'T' }],
};

test('our own files are whole in meta tags and structured data, and as they were elsewhere', () => {
  const page = (own) => `<html><head><META property="og:image" content="${own}/files/a.jpg?width=2&amp;v=1">
<meta name='x' content='${own}/assets/b.css'><link rel="stylesheet" href="/assets/theme.css">
<script type="application/ld+json">{"image":["${own}/files/a.jpg"],"logo":"${own ? 'https:\/\/a.test' : ''}\\/platform\\/l.svg"}</SCRIPT>
<script>const a = "/files/a.jpg", b = '<b>';</script></head><body><img src="/files/a.jpg"> 1 < 2 <meta</body></html>`;
  assert.equal(withWholeAddresses(page(''), 'https://a.test'), page('https://a.test'));
});

test('`https:` written before one of our own files', () => {
  const said = (html) => withWholeAddresses(html, 'https://a.test');
  for (const scheme of ['https:', 'http:']) {
    for (const [given, right] of [
      [`<meta content="${scheme}/files/a.jpg?v=1">`, '<meta content="https://a.test/files/a.jpg?v=1">'],
      [`<meta content=${scheme}/files/a.jpg>`, '<meta content=https://a.test/files/a.jpg>'],
      [`<script type="application/ld+json">["${scheme}\\/assets\\/a.svg"]</script>`, '<script type="application/ld+json">["https://a.test\\/assets\\/a.svg"]</script>'],
      [`<link href="${scheme}/assets/a.css">`, '<link href="/assets/a.css">'],
      [`<style>a{b:url(${scheme}/assets/a.png)}</style>`, '<style>a{b:url(/assets/a.png)}</style>'],
      [`<img src=${scheme}/files/a.png srcset="${scheme}/files/a.png 1x, ${scheme}/files/b.png 2x">`, '<img src=/files/a.png srcset="/files/a.png 1x, /files/b.png 2x">'],
      [`<a href="//share.test/?url=x&amp;media=${scheme}/files/a.png">`, '<a href="//share.test/?url=x&amp;media=https://a.test/files/a.png">'],
    ]) assert.equal(said(given), right);
  }
  for (const other of ['<img src="https://cdn.test/files/a.png">', '<a href="https:/about">', '<p>https: /files/a</p>']) assert.equal(said(other), other);
});

test('the parts of a page, in order, and nothing from a tag that never ends', () => {
  const kinds = (html) => [...partsOf(html)].map(({ kind, inside }) => (inside ? `${kind} ${inside}` : kind));
  assert.deepEqual(kinds('<meta a><LINK b><script>x</script><script type="application/ld+json">{}</script><metadata><meta c'), ['meta', 'link', 'script {}']);
  assert.deepEqual(kinds('<script type="application/ld+json">{} <meta a>'), ['meta']);
  assert.equal(withoutComments('a<!-- <meta> -->b<!---->c<!-- d'), 'abc<!-- d');
});

test('a tag of a theme counts, and one in a comment does not', () => {
  const html = withHeadFallbacks('<head><meta name="description" content="Own"><!-- <meta property="og:title" content="No"> --><script type="application/ld+json">{"@type": [ "WebPage"]}</script></head>', facts);
  assert.equal(html.match(/name="description"/g).length, 1);
  assert.match(html, /<meta property="og:title" content="T">/);
  assert.equal(html.match(/ld\+json/g).length, 1);
});

test('a page written to be slow is read in the time its length takes', () => {
  for (const again of ['<script application/ld+json ', '<script application/ld+json>', '<meta ', '<link ', '<!--', '<head ', '"@type" ', '"@type":   ', '&aaaaaaaaaaaaaaaaaaaa', '&a=https:', 'https:/files']) {
    for (const length of [50_000, 500_000]) {
      const text = again.repeat(length / again.length);
      for (const html of [text, `<head>${text}</head>`]) {
        const from = process.cpuUsage();
        withWholeAddresses(html, 'https://a.test');
        withHeadFallbacks(html, facts);
        withTitleFallback(html, 'T', 'S');
        const { user, system } = process.cpuUsage(from);
        assert.ok(user + system < 1_000_000, `${again} at ${length} took ${Math.round((user + system) / 1000)} ms`);
      }
    }
  }
});
