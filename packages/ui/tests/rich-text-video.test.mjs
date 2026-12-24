/**
 * UI · tests/rich-text-video.test.mjs
 * A video from the store's own files goes into the text, with a cover, and stays.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { driver, engines, launch } from './browser.mjs';
import { openEditor } from './editor-page.mjs';

const FILE = '/files/s1/files/tour.mp4?v=ab';

for (const engine of engines) {
  describe(`videos in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
      // Each picker answers at once, as somebody choosing the first file would.
      await page.addInitScript((file) => {
        const answer = (value) => ({ onSelect, onClose }) => {
          setTimeout(() => { onSelect(value); onClose(); });
          return null;
        };
        window.VIDEO_PICKER = answer({ url: file, name: 'tour.mp4' });
        window.IMAGE_PICKER = answer({ url: '/files/s1/files/cover.jpg', alt: '' });
      }, FILE);
    });
    after(() => browser?.close());
    const value = () => page.evaluate(() => window.VALUE);
    const button = (name) => page.locator('dialog[open]').getByRole('button', { name, exact: true });

    test('chosen from Files, with a cover, it is stored as a player', async () => {
      await openEditor(page, '<p>one</p>');
      await page.locator('[role=textbox] p').click();
      await page.locator('[data-tool=video]').click();
      await button('Choose from Files').click();
      await button('Add cover picture').click();
      await button('Change cover picture').waitFor();
      await page.getByLabel('Title').fill('Tour "one"');
      await button('Insert').click();
      await page.locator('.df-rte__embed').waitFor();
      assert.equal(await page.locator('.df-rte__embed').innerText(), 'Video: Tour "one"');
      const html = await value();
      assert.match(html, /<video src="\/files\/s1\/files\/tour\.mp4\?v=ab" poster="\/files\/s1\/files\/cover\.jpg" title="Tour &quot;one&quot;"/);
      assert.match(html, /controls=""/);
      assert.doesNotMatch(html, /autoplay/);
    });

    test('opening a post that has one, and typing beside it, keeps it', async () => {
      const stored = await value();
      await openEditor(page, stored);
      // Not the Home key: on a Mac only one of the engines moves the caret with it.
      await page.locator('[role=textbox] p').first().click({ position: { x: 1, y: 8 } });
      await page.keyboard.type('x');
      assert.equal(await value(), stored.replace(/<p>/, '<p>x'));
    });
  });
}
