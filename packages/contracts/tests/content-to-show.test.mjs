/**
 * Contracts · tests/content-to-show.test.mjs
 * Empty means nothing a reader would see.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { isRichTextBlank, wouldShowNothing } from '../dist/index.js';

test('words are not the only content', () => {
  for (const html of [
    '<p>a</p>', '<p>&amp;</p>', '<p><img src="/a.png" alt=""></p>', '<img alt="1 > 0" src="/a.png">',
    '<p><iframe src="https://www.youtube.com/embed/x"></iframe></p>',
    '<table><tbody><tr><td><br></td></tr></tbody></table>', '<hr>',
    '<p><a href="/files/s1/files/menu.pdf"></a></p>', '<p><a href="https://x.test/a/menu.pdf?v=1"></a></p>',
  ]) assert.ok(!isRichTextBlank(html), html);
});

test('markup that draws nothing is empty', () => {
  for (const html of [
    '', ' ', '<p><br></p>', '<h2>&nbsp;</h2><p>\u00a0\u200b</p>', '<p title="a > b"></p>', '<p>&#8203;</p>',
    '<img alt="gone">', '<img alt=" src=/a.png" src="">', '<iframe title="gone"></iframe>', '<ul><li></li></ul>',
    '<a href="/pages/about"></a>', '<a href="https://shop.test"></a>', '<a href="/index.html"></a>',
  ]) assert.ok(isRichTextBlank(html), html);
});

const at = (visibility, body = '', hasImage = false) => ({ visibility, body, hasImage });

test('nothing empty is shown or promised; a featured image is enough', () => {
  for (const visibility of ['visible', 'scheduled']) {
    assert.ok(wouldShowNothing(at(visibility), null));
    assert.ok(wouldShowNothing(at(visibility), at('hidden')));
    assert.ok(wouldShowNothing(at(visibility), at('scheduled')));
    assert.ok(wouldShowNothing(at(visibility), at('visible', '<p>a</p>')), 'emptied');
    assert.ok(wouldShowNothing(at(visibility), at('visible', '', true)), 'its image taken away');
    assert.ok(!wouldShowNothing(at(visibility, '', true), null));
  }
  assert.ok(!wouldShowNothing(at('hidden'), null));
});

test('a page with a template of its own shows that, until the template is taken away', () => {
  const drawn = { ...at('visible'), hasTemplate: true };
  assert.ok(!wouldShowNothing(drawn, null));
  assert.ok(!wouldShowNothing({ ...drawn, visibility: 'scheduled' }, at('hidden')));
  assert.ok(wouldShowNothing(at('visible'), drawn));
});

test('one already shown empty can be edited where it is', () => {
  assert.ok(!wouldShowNothing(at('visible', '<p></p>'), at('visible')));
  assert.ok(!wouldShowNothing(at('hidden'), at('visible')));
  assert.ok(wouldShowNothing(at('scheduled'), at('visible')));
});

test('it means what it meant when it was three patterns, on markup of every shape', () => {
  const INSIDE = `(?:[^>"']|"[^"]*"|'[^']*')`;
  const TAG = new RegExp(`<${INSIDE}*>`, 'g');
  const MEDIA = new RegExp(`<(?:img|iframe|video|audio)\\b${INSIDE}*?\\ssrc\\s*=\\s*["']?[^\\s"'>]`, 'i');
  const LINK = new RegExp(`<a\\b${INSIDE}*?\\shref\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'gi');
  const before = (html) =>
    !MEDIA.test(html) && !/<(?:td|th|hr)\b/i.test(html) &&
    ![...html.matchAll(LINK)].some(([, double, single]) => (double ?? single ?? '').startsWith('/files/x')) &&
    html.replace(TAG, '').trim() === '';
  const parts = [
    '<', '>', '"', "'", ' ', '<p>', '</p>', '<a', '<img', ' src=', ' src = "/a"', ' href="/files/x"', " href='/files/x'",
    ' href="/b"', ' alt="', '=', '\n', '<abbr', '<a href="/c">',
  ];
  let seed = 11;
  const next = (below) => (seed = (seed * 48271) % 2147483647) % below;
  let blank = 0;
  for (let i = 0; i < 200_000; i += 1) {
    const html = Array.from({ length: next(9) }, () => parts[next(parts.length)]).join('');
    const now = isRichTextBlank(html);
    assert.equal(now, before(html), JSON.stringify(html));
    if (now && html) blank += 1;
  }
  assert.ok(blank > 1_000, `only ${blank} of them were blank`);
});

test('a megabyte of openings that never close is answered like any other text', () => {
  const cost = (run) => {
    const from = process.cpuUsage();
    run();
    const { user, system } = process.cpuUsage(from);
    return user + system;
  };
  for (const unit of ['<a ', '<img ', '<a "', "<a '\"", '<', '<a href="', '<img src=', '< src', "<a a='"]) {
    const [small, large] = [50_000, 400_000].map((size) => {
      const html = unit.repeat(size / unit.length);
      return Math.min(...[1, 2, 3].map(() => cost(() => isRichTextBlank(html))));
    });
    assert.ok(large < Math.max(small, 2_000) * 24, `${unit}: ${small} then ${large}`);
  }
});
