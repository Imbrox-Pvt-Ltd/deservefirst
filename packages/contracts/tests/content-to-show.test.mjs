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

test('one already shown empty can be edited where it is', () => {
  assert.ok(!wouldShowNothing(at('visible', '<p></p>'), at('visible')));
  assert.ok(!wouldShowNothing(at('hidden'), at('visible')));
  assert.ok(wouldShowNothing(at('scheduled'), at('visible')));
});
