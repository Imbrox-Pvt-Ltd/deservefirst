/**
 * Files · tests/deleted-pictures.test.mjs
 * A deleted picture leaves the page, with an empty frame around it and nothing else.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { withoutDeletedPictures } from '../../../../dist/modules/files/application/index.js';

const GONE = '11111111-1111-4111-8111-111111111111';
const HERE = '22222222-2222-4222-8222-222222222222';
const at = (id, store = 's1') => `http://x.test/2026-01/files/${store}/files/${id}-a.jpg?v=ab12`;
const seen = (html, ...ids) => withoutDeletedPictures(html, 's1', new Set(ids.length ? ids : [GONE]));

test('a deleted picture goes, and the words and the other pictures stay', () => {
  const kept = `<img src="${at(HERE)}" alt="b">`;
  assert.equal(seen(`<p>One.</p><p><img src="${at(GONE)}" alt="a"></p><p>Two. ${kept}</p>`), `<p>One.</p><p>Two. ${kept}</p>`);
  assert.equal(seen(`<p>See <img src="${at(GONE)}"> here.</p>`), '<p>See  here.</p>');
  assert.equal(seen(`<figure><img src="${at(GONE)}"><figcaption>Hills</figcaption></figure>`), '<figure><figcaption>Hills</figcaption></figure>');
});

test('a cover goes with the link around it, and is not offered for sharing', () => {
  assert.equal(seen(`<h3>T</h3>\n<a class="post-row__image" href="/b/p">\n  <img src="${at(GONE)}&amp;width=800" srcset="x 1w">\n</a>\n<p>S</p>`), '<h3>T</h3>\n\n<p>S</p>');
  assert.equal(seen(`<meta property="og:image" content="${at(GONE)}"><meta name="description" content="${at(GONE)}">`), `<meta name="description" content="${at(GONE)}">`);
});

test('nor is a search engine told of it', () => {
  const told = (id) => `<script type="application/ld+json">{"headline":"T","image":"${at(id)}","datePublished":"x"}</script>`;
  assert.equal(seen(told(GONE)), '<script type="application/ld+json">{"headline":"T","datePublished":"x"}</script>');
  assert.equal(seen(told(HERE)), told(HERE));
});

test('nothing else is touched', () => {
  for (const html of [
    `<p><img src="${at(HERE)}"></p>`, `<p><img src="${at(GONE, 's2')}"></p>`,
    '<img src="https://elsewhere.test/a.jpg">', `<a href="${at(GONE)}">Download</a>`,
  ]) assert.equal(seen(html), html);
  assert.equal(seen(`<div id="hero"><img src="${at(GONE)}"></div>`), '<div id="hero"></div>');
  assert.equal(seen(`<div><img src="${at(GONE)}"><img src="${at(GONE)}"></div>`), '<div></div>');
});

test('a long page is read at once', () => {
  const from = performance.now();
  for (const text of ['<img ', '<a>', '>', ' ', '<p> ']) seen(`${text.repeat(300_000)}<img src="${at(GONE)}">`);
  seen(`<p> <img src="${at(GONE)}"> </p>`.repeat(20_000));
  assert.ok(performance.now() - from < 3000);
});
