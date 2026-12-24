/**
 * UI · tests/rich-text-blocks.test.mjs
 * Where the caret goes after a table, how an image says it can be changed, and
 * how somebody leaves a nested list.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { sanitiseRichText } from '@deservefirst/contracts';

import { driver, engines, launch } from './browser.mjs';
import { openEditor } from './editor-page.mjs';

for (const engine of engines) {
  describe(`blocks in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
    });
    after(() => browser?.close());

    const value = async () => {
      await page.waitForTimeout(40);
      return page.evaluate(() => window.VALUE);
    };
    const caretAtEndOf = async (selector) => {
      await page.evaluate((wanted) => {
        document.querySelector('[role=textbox]').focus();
        const node = document.querySelector(`[role=textbox] ${wanted}`);
        document.getSelection().collapse(node, node.childNodes.length);
      }, selector);
      await page.waitForTimeout(40);
    };

    test('typing after inserting a table fills its first cell', async () => {
      await openEditor(page, '<p>one</p>');
      await caretAtEndOf('p');
      await page.locator('[data-tool=table]').click();
      await page.locator('dialog[open] button').last().click();
      await page.waitForTimeout(80);
      await page.keyboard.type('Name');
      const html = await value();
      assert.match(html, /^<p>one<\/p><table>/);
      assert.match(html, /<table>(<thead>)?(<tbody>)?<tr><t[hd][^>]*>Name<\/t[hd]>/);
    });

    test('a selected image offers its options; the same button opens them', async () => {
      await openEditor(page, '<p>one</p><p><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="A" width="80" height="80"></p>');
      const options = page.locator('[data-tool="image:details"]');
      assert.equal(await options.count(), 0);
      await page.locator('[role=textbox] img').click();
      await options.click();
      await page.locator('dialog[open]').waitFor();
      assert.equal(await page.locator('dialog[open] input').first().inputValue(), 'A');
    });

    test('a picture with a caption keeps it, its words can be changed, and text can follow', async () => {
      const written = '<p>one</p><figure><img src="/a.jpg" alt="A"><figcaption>The loom</figcaption></figure>';
      await openEditor(page, written);
      await caretAtEndOf('figcaption');
      await page.keyboard.type(', 1902');
      const html = await value();
      assert.equal(html, written.replace('The loom', 'The loom, 1902'), 'nothing around it changed');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.type('After');
      assert.match(await value(), /<\/figure><p>After<\/p>$/);
    });

    test('a list directly in a list goes into the item before it, once somebody edits', async () => {
      const cases = [
        ['<ul><li>a</li><ul><li>b</li><ul><li>c</li></ul></ul><li>d</li></ul>', '<ul><li>a<ul><li>b<ul><li>c</li></ul></li></ul></li><li>d</li></ul>'],
        ['<ol><li>a</li><ul><li>b</li></ul><ul><li>c</li></ul></ol>', '<ol><li>a<ul><li>b</li><li>c</li></ul></li></ol>'],
        ['<ul><ul><li>a</li></ul><li>b</li></ul>', '<ul><li>a</li><li>b</li></ul>'],
        ['<ul><ol><ol><li>a</li></ol></ol></ul>', '<ol><li>a</li></ol>'],
      ];
      for (const [stored, tidy] of cases) {
        await openEditor(page, `${stored}<p>end</p>`);
        assert.equal(await value(), `${stored}<p>end</p>`, 'opening it changes nothing');
        await page.locator('[role=textbox] > p').click();
        assert.equal(await value(), `${stored}<p>end</p>`, 'nor does a click');
        await page.keyboard.press('End');
        await page.keyboard.type('!');
        const saved = await value();
        assert.equal(saved, `${tidy}<p>end!</p>`);
        assert.equal(sanitiseRichText(saved, 'staffContent').html, saved, 'the server keeps it as it is');
      }
    });

    test('Enter on an empty nested item goes up a level, and again leaves the list', async () => {
      await openEditor(page, '<ul><li>a<ul><li>b</li></ul></li><li>c</li></ul>');
      await caretAtEndOf('ul ul li');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('up');
      assert.equal(await value(), '<ul><li>a<ul><li>b</li></ul></li><li>up</li><li>c</li></ul>');
      await page.keyboard.press('Enter');
      await page.keyboard.press('Enter');
      await page.keyboard.type('out');
      assert.equal(await value(), '<ul><li>a<ul><li>b</li></ul></li><li>up</li></ul><p>out</p><ul><li>c</li></ul>');
    });
  });
}
