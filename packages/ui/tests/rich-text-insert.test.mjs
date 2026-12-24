/**
 * UI · tests/rich-text-insert.test.mjs
 * Where the caret stands once something was inserted: behind it.
 *
 * Every step is a real click or key. The picker answers as the one in the
 * screens does: it says what was chosen, then that it has closed.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { driver, engines, launch } from './browser.mjs';
import { openEditor } from './editor-page.mjs';

const PHOTO = 'https://files.test/photo.svg';
const DRAWING = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150"/></svg>';

for (const engine of engines) {
  describe(`inserting in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
      page.setDefaultTimeout(8000);
      await page.route(PHOTO, (route) => route.fulfill({ contentType: 'image/svg+xml', body: DRAWING }));
      await page.addInitScript((url) => {
        let asked = false;
        window.IMAGE_PICKER = ({ onSelect, onClose }) => {
          if (!asked) setTimeout(() => { asked = false; onSelect({ url, alt: '' }); onClose(); });
          asked = true;
          return null;
        };
      }, PHOTO);
    });
    after(() => browser?.close());

    /** What is stored, with a word for each thing that is not text. */
    const stored = async () => (await page.evaluate(() => window.VALUE))
      .replace(/<img[^>]*>/g, '[photo]')
      .replace(/<iframe[^>]*><\/iframe>/g, '[video]')
      .replace(/<table>.*?<\/table>/gs, '[table]')
      .replaceAll('\u00a0', ' ');
    const type = (text) => page.keyboard.type(text);
    const press = async (...keys) => { for (const key of keys) await page.keyboard.press(key); };
    /** Long enough for a dialog to give the focus back, which is what went wrong. */
    const settled = () => page.waitForTimeout(120);
    const tool = async (name, how) => {
      const button = page.locator(`[data-tool=${name}]`);
      if (how === 'keyboard') {
        await button.focus();
        await press('Enter');
      } else {
        await button.click();
      }
    };
    const photo = async (how) => {
      const count = await page.locator('[role=textbox] img').count();
      await tool('image', how);
      await page.locator('[role=textbox] img').nth(count).waitFor();
      await settled();
    };
    const video = async (how) => {
      const count = await page.locator('.df-rte__embed').count();
      await tool('video', how);
      await page.locator('dialog[open]').waitFor();
      await type('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      await press('Enter');
      await page.locator('.df-rte__embed').nth(count).waitFor();
      await settled();
    };
    const start = async (html = '') => {
      await openEditor(page, html);
      await page.locator('[role=textbox]').click();
    };
    const back = (count) => press(...Array.from({ length: count }, () => 'ArrowLeft'));

    for (const how of ['mouse', 'keyboard']) {
      test(`by ${how}: words follow a photo, wherever it was put`, async () => {
        await start();
        await photo(how);
        await type('next');
        assert.equal(await stored(), '<p>[photo]next</p>');

        await start();
        await type('One');
        await photo(how);
        await type('next');
        assert.equal(await stored(), '<p>One[photo]next</p>');

        await start();
        await type('One');
        await press('Enter');
        await photo(how);
        await type('next');
        assert.equal(await stored(), '<p>One</p><p>[photo]next</p>');

        await start();
        await type('One two');
        await back(3);
        await photo(how);
        await type('next ');
        assert.equal(await stored(), '<p>One [photo]next two</p>');
      });

      test(`by ${how}: words follow a video, wherever it was put`, async () => {
        await start();
        await video(how);
        await type('next');
        assert.equal(await stored(), '<p>[video]</p><p>next</p>');

        await start();
        await type('One two');
        await back(3);
        await video(how);
        await type('next ');
        assert.equal(await stored(), '<p>One </p><p>[video]</p><p>next two</p>');
      });

      test(`by ${how}: two inserted one after the other keep their order`, async () => {
        await start();
        await photo(how);
        await video(how);
        await type('end');
        assert.equal(await stored(), '<p>[photo]</p><p>[video]</p><p>end</p>');

        await start();
        await video(how);
        await photo(how);
        await photo(how);
        await type('end');
        assert.equal(await stored(), '<p>[video]</p><p>[photo][photo]end</p>');

        await start();
        await video(how);
        await video(how);
        await type('end');
        assert.equal(await stored(), '<p>[video]</p><p>[video]</p><p>end</p>');
      });
    }

    test('End behind a photo as wide as the text stays behind it', async () => {
      await start();
      await type('One');
      await press('Enter');
      await page.addStyleTag({ content: '[role=textbox] img { width: 100%; }' });
      await photo();
      await press('End');
      await type('next');
      assert.equal(await stored(), '<p>One</p><p>[photo]next</p>');
    });

    test('Enter behind a photo makes a new line', async () => {
      await start();
      await type('One');
      await photo();
      await press('Enter');
      await type('next');
      assert.equal(await stored(), '<p>One[photo]</p><p>next</p>');
    });

    test('in a list and in a cell too', async () => {
      await start('<ul><li>one</li></ul>');
      await page.locator('li').click();
      await press('End');
      await photo();
      await type('next');
      assert.equal(await stored(), '<ul><li>one[photo]next</li></ul>');

      for (const put of [photo, video]) {
        await openEditor(page, '<table><tbody><tr><td>one</td><td>two</td></tr></tbody></table>');
        await page.locator('td').first().click();
        await press('End');
        await put();
        await type('next');
        const cell = await page.locator('td').first().innerHTML();
        assert.match(cell.replace(/<img[^>]*>|<span[^>]*data-df-embed.*?<\/span>/, '[it]').replace(/<[^>]*>/g, ''), /^one\[it\]next$/);
      }
    });

    test('a video between two texts has a line of its own behind it, kept once it is used', async () => {
      await start('<p>one</p><p>two</p>');
      await page.locator('[role=textbox] p').first().click();
      await press('End');
      await video();
      assert.equal(await stored(), '<p>one</p><p>[video]</p><p>two</p>');
      await type('next');
      assert.equal(await stored(), '<p>one</p><p>[video]</p><p>next</p><p>two</p>');
    });

    test('a line follows a video that is put before a table', async () => {
      await start('<p>one</p><table><tbody><tr><td>two</td></tr></tbody></table>');
      await page.locator('[role=textbox] p').first().click();
      await press('End');
      await video();
      assert.equal(await stored(), '<p>one</p><p>[video]</p>[table]');
      await type('next');
      assert.equal(await stored(), '<p>one</p><p>[video]</p><p>next</p>[table]');
    });

    test('words follow a pasted table, and an empty one is there to be filled', async () => {
      const cells = (words) => `<table><tbody><tr><td>${words}</td><td>${words}</td></tr></tbody></table>`;
      for (const [html, expected] of [
        [cells('a'), '<p>one</p>[table]<p>next</p><p>two</p>'],
        [cells(''), '<p>one</p>[table]<p>two</p>'],
      ]) {
        await openEditor(page, '<p>one</p><p>two</p>');
        await page.locator('[role=textbox] p').first().click();
        await press('End');
        await page.evaluate((table) => {
          const event = new Event('paste', { bubbles: true, cancelable: true });
          event.clipboardData = { getData: (kind) => (kind === 'text/html' ? table : ''), files: [] };
          document.querySelector('[role=textbox]').dispatchEvent(event);
        }, html);
        await type('next');
        assert.equal(await stored(), expected);
      }
      assert.match(await page.locator('td').first().innerHTML(), /^next/);
    });

    test('one undo takes it away and puts the caret back', async () => {
      for (const put of [photo, video]) {
        await start();
        await type('One two');
        await back(3);
        await put();
        await press('ControlOrMeta+z');
        assert.equal(await stored(), '<p>One two</p>');
        await type('and ');
        assert.equal(await stored(), '<p>One and two</p>');
      }
    });

    test('a click below a photo or a video at the end goes on behind it', async () => {
      for (const [html, thing] of [
        [`<p>One</p><p><img src="${PHOTO}" alt=""></p>`, 'img'],
        ['<p>One</p><p><iframe src="https://www.youtube.com/embed/dQw4w9WgXcQ" title="Tour"></iframe></p>', '.df-rte__embed'],
      ]) {
        // Just under it, and far below in the empty part of the surface.
        for (const below of [14, 60]) {
          await openEditor(page, html);
          await page.evaluate(() => { document.querySelector('[role=textbox]').style.minHeight = '640px'; });
          await page.waitForTimeout(200);
          const box = await page.locator(`[role=textbox] ${thing}`).boundingBox();
          assert.ok(box.height > 100, 'the photo is there to be clicked under');
          await page.mouse.click(box.x + 60, box.y + box.height + below);
          await type('next');
          // Engines differ in whether that is the line of the photo or one under it.
          assert.match(await stored(), thing === 'img' ? /^<p>One<\/p><p>\[photo\](<\/p><p>)?next<\/p>$/ : /^<p>One<\/p><p>\[video\]<\/p><p>next<\/p>$/, `${thing}, ${below} below`);
        }
      }
    });

    test('opening a text that ends with a photo changes nothing', async () => {
      const html = `<p>One</p><p><img src="${PHOTO}" alt=""></p>`;
      await openEditor(page, html);
      await page.locator('[role=textbox] p').first().click();
      assert.equal(await page.evaluate(() => window.VALUE), html);
      await type('x');
      assert.match(await stored(), /^<p>.*x.*<\/p><p>\[photo\]<\/p>$/);
    });
  });
}
