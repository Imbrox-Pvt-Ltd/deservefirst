/**
 * UI · tests/rich-text-paste.test.mjs
 * Lists copied from a word processor keep their kind, their depth and their numbers.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch } from './browser.mjs';

const script = driver && bundle(`
  var clean = require('./kit/rich-text/paste').cleanPastedHtml;
  window.paste = function (html) { return clean(html).html.replace(/>\\s+</g, '><').replace(/\\s+(?=<)/g, ''); };
`);

/** One item as Word puts it on the clipboard: a paragraph with a level and a typed marker. */
const item = (marker, words, level = 1, list = 0) =>
  `<p class=MsoListParagraph style='text-indent:-18.0pt;mso-list:l${list} level${level} lfo${list + 1}'><![if !supportLists]>` +
  `<span style='mso-list:Ignore'>${marker}<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp; </span></span><![endif]>${words}</p>\n`;

const CASES = {
  'numbers directly after bullets': [
    item('·', 'Coat') + item('·', 'Tea') + item('1.', 'Pier', 1, 1) + item('2.', 'Tower', 1, 1),
    '<ul><li>Coat</li><li>Tea</li></ul><ol><li>Pier</li><li>Tower</li></ol>',
  ],
  'bullets directly after numbers': [
    item('1.', 'Pier') + item('·', 'Coat', 1, 1),
    '<ol><li>Pier</li></ol><ul><li>Coat</li></ul>',
  ],
  'numbers inside bullets, and bullets again': [
    item('·', 'Coat') + item('1.', 'wool', 2) + item('2.', 'felt', 2) + item('·', 'Tea'),
    '<ul><li>Coat<ol><li>wool</li><li>felt</li></ol></li><li>Tea</li></ul>',
  ],
  'both kinds inside one item': [
    item('1.', 'Pack') + item('o', 'coat', 2) + item('a.', 'first', 2) + item('b.', 'second', 2) + item('2.', 'Go'),
    '<ol><li>Pack<ul><li>coat</li></ul><ol><li>first</li><li>second</li></ol></li><li>Go</li></ol>',
  ],
  'three levels down and straight back': [
    item('1.', 'A') + item('a.', 'B', 2) + item('i.', 'C', 3) + item('2.', 'D'),
    '<ol><li>A<ol><li>B<ol><li>C</li></ol></li></ol></li><li>D</li></ol>',
  ],
  'a list that starts later than 1': [
    item('3.', 'Third') + item('4.', 'Fourth'),
    '<ol start="3"><li>Third</li><li>Fourth</li></ol>',
  ],
  'numbers that go on after a paragraph': [
    item('1.', 'One') + '<p class=MsoNormal>Rest.</p>' + item('2.', 'Two'),
    '<ol><li>One</li></ol><p>Rest.</p><ol start="2"><li>Two</li></ol>',
  ],
  'numbers that begin again are a second list': [
    item('1.', 'One') + item('2.', 'Two') + item('1.', 'Uno', 1, 1),
    '<ol><li>One</li><li>Two</li></ol><ol><li>Uno</li></ol>',
  ],
  'letters go past i, and outline numbers count by their last part': [
    [...'abcdefghij'].map((letter) => item(`${letter})`, letter)).join('') + '<p>-</p>' + item('1.', 'A') + item('1.1.', 'B', 2) + item('1.2.', 'C', 2),
    `<ol>${[...'abcdefghij'].map((letter) => `<li>${letter}</li>`).join('')}</ol><p>-</p><ol><li>A<ol><li>B</li><li>C</li></ol></li></ol>`,
  ],
  'links to notes and headings of the other document are only words': [
    '<p>Wool<a href="#_ftn1" name="_ftnref1"><sup>[1]</sup></a> is <a href="https://example.test/a#b">warm</a>.</p><p><a href="#_ftnref1">[1]</a> A note.</p>',
    '<p>Wool<sup>[1]</sup> is<a href="https://example.test/a#b">warm</a>.</p><p>[1] A note.</p>',
  ],
  'a real list with a start, as other programs write it': [
    '<ol start="5"><li>Five</li></ol><ol start="x"><li>One</li></ol>',
    '<ol start="5"><li>Five</li></ol><ol><li>One</li></ol>',
  ],
};

for (const engine of engines) {
  describe(`pasted lists in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
      await page.addScriptTag({ content: script });
    });
    after(() => browser?.close());
    for (const [name, [copied, stored]] of Object.entries(CASES)) {
      test(name, async () => assert.equal(await page.evaluate((html) => window.paste(html), copied), stored));
    }
  });
}
