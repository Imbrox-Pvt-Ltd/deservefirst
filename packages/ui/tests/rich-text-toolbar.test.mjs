/**
 * UI · tests/rich-text-toolbar.test.mjs
 * What the toolbar offers: styles with a quote among them, alignment behind one
 * button, rows and columns on either side of a cell, a link's title, and the
 * smaller toolbars of a setting. It is one row at every width.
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

    /** Where every drawn tool of the toolbar is, and whether a finger can hit it. */
    const row = () => page.locator('.df-rte__toolbar [data-tool]').evaluateAll((found) =>
      found.filter((entry) => entry.getClientRects().length > 0).map((entry) => {
        const { top, right, width, height } = entry.getBoundingClientRect();
        const edge = entry.closest('.df-rte').getBoundingClientRect().right;
        return { id: entry.dataset.tool, top: Math.round(top), inside: right <= edge, large: width >= 40 && height >= 40 };
      }));
    const ALL = ['block', 'bold', 'italic', 'underline', 'color', 'align', 'link', 'image', 'video', 'table', 'ul', 'ol', 'outdent', 'indent', 'clear', 'undo', 'redo', 'source'];

    test('at every width it is one row, and what has no room is in the menu at its end', async () => {
      for (const locale of ['en', 'fr']) {
        // The editor's column at 1440, 1280 and 1100 px, a translation beside its original, and a phone.
        for (const [viewport, width] of [[1440, 726], [1280, 654], [1100, 474], [1100, 342], [390, 324]]) {
          await page.setViewportSize({ width: viewport, height: 900 });
          await openEditor(page, '<p>one</p>', undefined, locale);
          await page.evaluate((px) => { document.getElementById('app').style.width = `${px}px`; }, width);
          await page.waitForTimeout(60);
          const drawn = await row();
          const where = `${locale} ${width}: ${JSON.stringify(drawn)}`;
          assert.equal(new Set(drawn.map(({ top }) => top)).size, 1, where);
          assert.ok(drawn.every(({ inside }) => inside), where);
          if (viewport === 390) assert.ok(drawn.every(({ large }) => large), where);
          const ids = drawn.map(({ id }) => id).filter((id) => id !== 'more');
          assert.equal(ids.length === ALL.length, !drawn.some(({ id }) => id === 'more'), where);
          // 760 px of column, less the card's own padding and line, holds them all.
          if (viewport === 1440) assert.deepEqual(ids, ALL, where);
          // What stands last ends at the edge of the row, apart from the others.
          assert.ok(await page.locator('.df-rte__toolbar').evaluate((bar) => {
            const last = [...bar.querySelectorAll('[data-tool]')].filter((node) => node.getClientRects().length > 0).at(-1);
            return bar.getBoundingClientRect().right - last.getBoundingClientRect().right <= 8;
          }), where);
          if (ids.length === ALL.length) continue;
          await tool('more').click();
          const offered = await page.locator('.df-rte__toolbar [role^=menuitem]').count();
          assert.equal(ids.length + offered, ALL.length, `${where} and ${offered} in the menu`);
        }
      }
      await page.setViewportSize({ width: 1280, height: 900 });
    });

    test('the menu works from the keyboard, and one tab stop is always drawn', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      await openEditor(page, '<p>one</p>');
      await caretIn('p');
      await tool('block').focus();
      await page.keyboard.press('End');
      const focused = () => page.evaluate(() => document.activeElement.dataset.tool ?? document.activeElement.textContent);
      assert.equal(await focused(), 'more');
      await page.keyboard.press('Enter');
      assert.equal(await focused(), 'Underline');
      await page.keyboard.press('Escape');
      assert.equal(await focused(), 'more');
      await page.keyboard.press('Enter');
      for (let at = 0; at < 6; at += 1) await page.keyboard.press('ArrowDown');
      assert.equal(await focused(), 'Bulleted list');
      await page.keyboard.press('Enter');
      assert.equal(await value(), '<ul><li>one</li></ul>');
      assert.equal(await page.locator('.df-rte__toolbar [role=menu]').count(), 0);

      // A row of choices that a tool in the menu opened gives the focus back to the menu.
      await tool('more').click();
      await page.getByRole('menuitem', { name: 'Alignment' }).click();
      await tool('align:left').focus();
      await page.keyboard.press('Escape');
      assert.equal(await focused(), 'more');

      await page.setViewportSize({ width: 1280, height: 900 });
      await tool('table').focus();
      await page.evaluate(() => { document.getElementById('app').style.width = '320px'; });
      await page.waitForTimeout(80);
      const stops = await page.locator('[data-tool][tabindex="0"]').evaluateAll((all) => all.map((each) => [each.dataset.tool, each.getClientRects().length > 0]));
      assert.deepEqual(stops, [['more', true]]);
    });

    test('HTML chosen from the menu leaves its own button to come back by', async () => {
      await page.setViewportSize({ width: 390, height: 900 });
      await openEditor(page, '<p>one</p>');
      await tool('more').click();
      await page.getByRole('menuitemcheckbox', { name: 'HTML' }).click();
      assert.deepEqual((await row()).map(({ id }) => id), ['source']);
      await tool('source').click();
      assert.ok((await row()).some(({ id }) => id === 'more'));
      await page.setViewportSize({ width: 1280, height: 900 });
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
      const drawn = () => page.locator('[data-tool]').evaluateAll((all) => all.filter((each) => each.getClientRects().length > 0).map((each) => each.dataset.tool));
      const written = '<h2>one</h2><table><tbody><tr><td>a</td></tr></tbody></table>';
      await openEditor(page, written, 'short');
      assert.deepEqual(await drawn(), ['block', 'bold', 'italic', 'underline', 'link', 'ul', 'ol']);
      await caretIn('td');
      assert.deepEqual(await drawn(), ['block', 'bold', 'italic', 'underline', 'link', 'ul', 'ol']);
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
