/**
 * Storefront · tests/excerpt-text.test.mjs
 * An excerpt is HTML where markup is wanted and words everywhere else, so a
 * reader sees `&` and never `&amp;` (**SF-2**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  articleDrop, articleJsonLd, createDropContext, lintTemplate, metaDescriptionFrom, plainText, renderAtomFeed,
} from '../../../dist/storefront/domain/index.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';

const STORED = '<p>Ampersands &amp; accents</p><p>caf<em>é</em> &lt;b&gt; &amp;lt; it&#8217;s</p>';
const WORDS = 'Ampersands & accents café <b> &lt; it\u2019s';
const post = { id: 'p', blogId: 'b', blogHandle: 'news', handle: 'x', title: 'X', excerpt: STORED, body: '<p>Body</p>' };
const context = createDropContext({ currency: 'USD', locale: 'en', baseUrl: 'https://x.test', load: {} });

test('entities are decoded once, and only blocks part words', () => {
  assert.equal(plainText(STORED), WORDS);
  assert.equal(plainText('&#0;&#xD800;a&unknown;'), 'a&unknown;');
});

test('the first-party theme prints what the author typed', async () => {
  const row = readFileSync(new URL('../../../../../tools/platform-cli/blog-theme/snippets/post-row.liquid', import.meta.url), 'utf8');
  const lines = row.split('\n').filter((line) => /summary/.test(line) && !/comment/.test(line)).join('\n');
  const html = await createThemeEngine(defaultContext()).render(lines, { article: articleDrop(post, context) });
  assert.match(html, /Ampersands &amp; accents café &lt;b&gt; &amp;lt; it’s/);
  assert.doesNotMatch(html, /&amp;amp;/);
});

test('the same words describe the post to a search engine', () => {
  const description = metaDescriptionFrom(post.excerpt, post.body);
  assert.equal(description, WORDS);
  assert.equal(articleJsonLd({ title: 'X', url: 'https://x.test/', description }).description, WORDS);
});

test('a theme and a feed still get the markup', () => {
  assert.equal(articleDrop(post, context).excerpt, STORED);
  const feed = renderAtomFeed({
    id: 'i', title: 'T', locale: 'en', selfUrl: 'https://x.test/a', pageUrl: 'https://x.test/b', shopName: 'S',
    entries: [{ id: 'e', url: 'https://x.test/c', title: 'X', summary: STORED, content: '', publishedAt: '2026-01-01' }],
  });
  assert.match(feed, /<summary type="html">&lt;p&gt;Ampersands &amp;amp; accents/);
});

test('a post with no excerpt is summed up by its body, clean and escaped once', async () => {
  const body = '<h2>Dye&nbsp;day</h2><p>Salt &amp; light&nbsp;&mdash; &quot;slow&quot;</p><table><tr><td>a</td><td>b</td></tr></table>';
  for (const excerpt of [null, '', '<p></p>', '<p>&nbsp;</p>']) {
    const drop = articleDrop({ ...post, excerpt, body }, context);
    assert.equal(drop.summary, 'Dye day Salt & light — "slow" a b');
    const html = await createThemeEngine(defaultContext()).render('{{ article.summary | truncatewords: 34 | escape }}', { article: drop });
    assert.doesNotMatch(html, /&amp;(?:amp|nbsp|quot)|&nbsp;/);
    assert.equal(metaDescriptionFrom(excerpt, body), drop.summary);
  }
});

test('a long opening is cut between words and never inside a character', () => {
  const summaryOf = (body) => articleDrop({ ...post, excerpt: null, body }, context).summary;
  const english = summaryOf('wonderful linen '.repeat(60));
  assert.match(english, / (?:wonderful|linen)…$/);
  assert.ok(english.length <= 321);
  const parts = (text) => [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text)].map((s) => s.segment);
  for (const unit of ['👩‍👩‍👧', '🇫🇷', 'e\u0301', '日本語の朝は静かです。', 'صباح الخير يا نور ']) {
    const source = unit.repeat(400);
    const cut = summaryOf(source).slice(0, -1);
    assert.ok(cut.length > 150 && cut.length <= 320, unit);
    assert.deepEqual(parts(cut), parts(source).slice(0, parts(cut).length), unit);
  }
});

test('the theme check asks for the words to be escaped, and leaves the markup alone', () => {
  const rules = (source) => lintTemplate('x.liquid', source).map((finding) => finding.rule);
  assert.ok(rules('{{ article.summary }}').includes('unescaped-text'));
  assert.ok(!rules('{{ article.excerpt }}').includes('unescaped-text'));
});
