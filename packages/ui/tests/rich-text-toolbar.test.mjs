/**
 * UI · tests/rich-text-toolbar.test.mjs
 * What the toolbar offers: styles with a quote among them, alignment behind one
 * button, rows and columns on either side of a cell, a link's title, and the
 * smaller toolbars of a setting.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { driver, engines, launch } from './browser.mjs';
import { openEditor } from './editor-page.mjs';

for (const engine of engines) {
  describe(`toolbar in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
    });
    after(() => browser?.close());

    const tool = (id) => page.locator(`[data-tool="${id}"]`);
    const value = async () => {
      await page.waitForTimeout(40);
      return page.evaluate(() => window.VALUE);
    };
    const caretIn = async (selector) => {
      await page.evaluate((wanted) => {
        document.querySelector('[role=textbox]').focus();
        document.getSelection().collapse(document.querySelector(`[role=textbox] ${wanted}`), 0);
      }, selector);
      await page.waitForTimeout(40);
    };

    test('all tools fit in one row of an editor\'s main column', async () => {
      await page.setViewportSize({ width: 1440, height: 900 });
      for (const locale of ['en', 'fr']) {
        await openEditor(page, '<p>one</p>', undefined, locale);
        // 760 px of column, less the card's own padding and line.
        await page.evaluate(() => { document.getElementById('app').style.width = '726px'; });
        const tools = await page.locator('.df-rte__toolbar [data-tool]').evaluateAll((found) =>
          found.map((entry) => entry.getBoundingClientRect()).map(({ top, right }) => [Math.round(top), Math.round(right)]));
        assert.equal(new Set(tools.map(([top]) => top)).size, 1, `${locale}: ${JSON.stringify(tools)}`);
      }
    });

    test('on a phone the tools take three rows below the styles, large enough to touch', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      await openEditor(page, '<p>one</p>');
      const tools = await page.locator('.df-rte__toolbar button[data-tool]').evaluateAll((found) =>
        found.map((entry) => entry.getBoundingClientRect()).map(({ top, width, height }) => [Math.round(top), width >= 40 && height >= 40]));
      await page.setViewportSize({ width: 1280, height: 900 });
      assert.ok(new Set(tools.map(([top]) => top)).size <= 3, JSON.stringify(tools));
      assert.ok(tools.every(([, large]) => large));
    });

    test('a quote is one of the styles, and another style ends it', async () => {
      await openEditor(page, '<p>one</p><p>two</p>');
      await caretIn('p');
      await tool('block').selectOption('quote');
      assert.equal(await value(), '<blockquote><p>one</p></blockquote><p>two</p>');
      assert.equal(await tool('block').inputValue(), 'quote');
      await tool('block').selectOption('h2');
      assert.equal(await value(), '<h2>one</h2><p>two</p>');
      await page.keyboard.press('ControlOrMeta+z');
      assert.equal(await value(), '<blockquote><p>one</p></blockquote><p>two</p>', 'one step back');
    });

    test('alignment opens from one button, closes when chosen, and Escape closes it too', async () => {
      await openEditor(page, '<p>one</p>');
      await caretIn('p');
      assert.equal(await tool('align:center').count(), 0);
      await tool('align').click();
      await tool('align:center').click();
      assert.equal(await value(), '<p style="text-align: center">one</p>');
      assert.equal(await tool('align:center').count(), 0);
      await tool('align').focus();
      await page.keyboard.press('Enter');
      await tool('align:left').focus();
      await page.keyboard.press('Escape');
      assert.equal(await page.evaluate(() => document.activeElement.dataset.tool), 'align');
      assert.equal(await page.locator('[data-tool][tabindex="0"]').count(), 1);
    });

    test('rows and columns go in on either side of the cell', async () => {
      await openEditor(page, '<table><tbody><tr><td>a</td><td>b</td></tr></tbody></table>');
      const words = async () => {
        await value();
        return page.evaluate(() => [...document.querySelectorAll('[role=textbox] tr')]
          .map((row) => [...row.cells].map((cell) => cell.textContent || '-').join(' ')));
      };
      await caretIn('td:nth-child(2)');
      await tool('table:rowBefore').click();
      await page.keyboard.type('up');
      assert.deepEqual(await words(), ['- up', 'a b']);
      await tool('table:columnBefore').click();
      await page.keyboard.type('left');
      assert.deepEqual(await words(), ['- left up', 'a - b']);
      await tool('table:rowAfter').click();
      await tool('table:columnAfter').click();
      await page.keyboard.type('x');
      assert.deepEqual(await words(), ['- left - up', '- - x -', 'a - - b']);
    });

    test('a link keeps its title, and an emptied one is taken off', async () => {
      await openEditor(page, '<p><a href="/a" title="Old" rel="nofollow">one</a></p>');
      await caretIn('a');
      await tool('link').click();
      const title = page.locator('dialog[open] input').nth(1);
      assert.equal(await title.inputValue(), 'Old');
      await title.fill('New');
      await page.locator('dialog[open] select').selectOption('new');
      await page.locator('dialog[open] button', { hasText: 'Apply' }).click();
      await page.waitForTimeout(80);
      assert.match(await value(), /title="New"/);
      assert.match(await value(), /target="_blank"/);
      assert.match(await value(), /rel="[^"]*noopener/);
      await caretIn('a');
      await tool('link').click();
      await page.locator('dialog[open] input').nth(1).fill('');
      await page.locator('dialog[open] button', { hasText: 'Apply' }).click();
      await page.waitForTimeout(80);
      assert.doesNotMatch(await value(), /title=/);
    });

    test('a smaller toolbar draws only its own buttons and leaves the text alone', async () => {
      const drawn = () => page.locator('[data-tool]').evaluateAll((all) => all.map((each) => each.dataset.tool));
      const written = '<h2>one</h2><table><tbody><tr><td>a</td></tr></tbody></table>';
      await openEditor(page, written, 'short');
      assert.deepEqual(await drawn(), ['block', 'bold', 'italic', 'underline', 'ul', 'ol', 'link']);
      await caretIn('td');
      assert.deepEqual(await drawn(), ['block', 'bold', 'italic', 'underline', 'ul', 'ol', 'link']);
      assert.equal(await value(), written);
      await openEditor(page, '<p>one</p>', 'inline');
      assert.deepEqual(await drawn(), ['bold', 'italic', 'link']);
      assert.equal(await page.locator('[data-tool][tabindex="0"]').count(), 1);
      await caretIn('p');
      await page.keyboard.press('ControlOrMeta+u');
      await page.keyboard.press('ControlOrMeta+Alt+Digit2');
      await page.keyboard.type('x');
      assert.equal(await value(), '<p>xone</p>');
      await page.keyboard.press('ControlOrMeta+z');
      assert.equal(await value(), '<p>one</p>');
    });
  });
}
