/**
 * apps/api · tests/quick-patterns.test.mjs
 * Patterns that were rewritten to be quick still mean what they meant.
 *
 * Each old pattern is kept here and asked the same thousands of short texts as
 * the new one, built from the characters that either of them treats specially.
 * Time is compared by growth, so a busy machine cannot fail it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isRichTextBlank, stripTags } from '@deservefirst/contracts';

import { cleanSvg } from '../dist/modules/files/domain/svg.js';
import { normaliseRedirectPath } from '../dist/storefront/domain/redirects.js';

/** The same texts every run. */
function* textsOf(parts, count = 20_000) {
  let seed = 7;
  const next = (below) => (seed = (seed * 48271) % 2147483647) % below;
  for (let i = 0; i < count; i += 1) yield Array.from({ length: next(9) }, () => parts[next(parts.length)]).join('');
}

/** Four times the text may take up to eight times as long: sixteen is the square. */
function growsWithTheText(run, unit, length) {
  const cost = (size) => {
    const text = unit.repeat(Math.ceil(size / unit.length));
    return Math.min(...[1, 2, 3, 4, 5].map(() => {
      const from = process.cpuUsage();
      run(text);
      const { user, system } = process.cpuUsage(from);
      return user + system;
    }));
  };
  const small = Math.max(cost(length), 200);
  assert.ok(cost(length * 4) < small * 8, `${JSON.stringify(unit)} takes much longer than its length explains`);
}

test('a redirect address loses the same slashes', () => {
  const before = (text) => {
    const trimmed = text.length > 1 ? text.replace(/\/+$/, '') : text;
    return trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  };
  for (const text of textsOf(['/', 'a', '-', 'b/', '//'])) assert.equal(normaliseRedirectPath(text), before(text));
  growsWithTheText((text) => normaliseRedirectPath(`${text}x`), '/', 50_000);
});

test('a style in a drawing is accepted and refused as before', () => {
  const before = (css) => css.split(/url\s*\(/i).slice(1).every((rest) => /^\s*['"]?\s*#/.test(rest));
  const after = (css) => cleanSvg(`<svg xmlns="http://www.w3.org/2000/svg"><g fill="${css}"/></svg>`).body.toString().includes('fill=');
  for (const css of textsOf(['url(', ' ', "'", '#', 'a', ')', 'url (', '\t'], 5_000)) {
    assert.equal(after(css), before(css), JSON.stringify(css));
  }
  growsWithTheText((text) => after(`url(${text}x`), ' ', 50_000);
});

test('the attributes of a drawing are read as before', () => {
  const read = (pattern, text) => [...text.matchAll(pattern)].map((match) => [...match]);
  const before = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  const after = /(?<![\w:.-])([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  // Only what the token in front of it lets through: whole attributes with space between.
  for (const text of textsOf([' a="b"', " x:y='c'", ' d = "e=f"', ' g-h="i j"', "\n k='\"'"])) {
    assert.deepEqual(read(after, text), read(before, text));
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9"><path id="a" d="M0 0" fill = \'red\'/></svg>';
  assert.match(cleanSvg(svg).body.toString(), /<path id="a" d="M0 0" fill="red"\/>/);
  growsWithTheText((text) => cleanSvg(`<svg xmlns="http://www.w3.org/2000/svg" id="${text}"/>`), 'a', 50_000);
});

test('a link to a file still counts as something to see', () => {
  const before = (href) => {
    const path = href.replace(/^(?:[a-z]+:)?\/\/[^/?#]*/i, '').replace(/[?#].*$/, '');
    return /^\/files\/./.test(path) || (/\/[^/]+\.[a-z0-9]{2,5}$/i.test(path) && !/\.(?:html?|php|aspx?)$/i.test(path));
  };
  for (const href of textsOf(['/', 'files/', 'a', '.pdf', '.html', '?', '#', 'https://', 'x.test'])) {
    assert.equal(!isRichTextBlank(`<a href="${href}"></a>`), before(href), href);
  }
  growsWithTheText((text) => isRichTextBlank(`<a href="${text}\n"></a>`), '#', 50_000);
});

test('tags leave the same words behind', () => {
  for (const html of textsOf(['<', '>', 'a', ' ', '<b>', '</b>', '"', '&lt;'])) {
    assert.equal(stripTags(html, ' '), html.replace(/<[^>]*>/g, ' '));
  }
  growsWithTheText((text) => stripTags(text, ' '), '<', 50_000);
});
