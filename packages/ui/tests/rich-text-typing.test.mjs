/**
 * UI · tests/rich-text-typing.test.mjs
 * Formatting turned on or off with nothing selected is what the next key gets.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var Editor = require('./kit/RichTextEditor').RichTextEditor;
  function Screen() {
    var state = React.useState(window.INITIAL);
    window.VALUE = state[0];
    return React.createElement(Editor, {
      label: 'Content', value: state[0], onChange: state[1],
      renderImagePicker: function () { return null; },
    });
  }
  window.start = function () { client.createRoot(document.getElementById('app')).render(React.createElement(Screen)); };
`);

const STYLES = {
  bold: ['<strong>', '</strong>'],
  italic: ['<em>', '</em>'],
  underline: ['<u>', '</u>'],
  color: ['<span color>', '</span>'],
  highlight: ['<span background-color>', '</span>'],
};
const COLOURS = { color: ['color', '#b3261e'], highlight: ['background-color', '#fdf0b8'] };

for (const engine of engines) {
  describe(`typing in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => {
      browser = await launch(engine);
      page = await browser.newPage();
    });
    after(() => browser?.close());

    const open = async (html) => {
      await page.goto('about:blank');
      await page.setContent('<!doctype html><div id="app"></div>');
      await page.addStyleTag({ content: styles });
      await page.evaluate((initial) => { window.INITIAL = initial; }, html);
      await page.addScriptTag({ content: script });
      await page.evaluate(() => window.start());
      await page.locator('[role=textbox]').waitFor();
    };
    const pause = () => page.waitForTimeout(30);
    const value = async () => {
      await pause();
      return page.evaluate(() => window.VALUE);
    };
    const type = async (text) => {
      for (const letter of text) {
        await (letter === '\n' ? page.keyboard.press('Enter') : page.keyboard.type(letter));
        await pause();
      }
    };
    /** Puts the caret at an offset into the first paragraph's text. */
    const caret = async (offset) => {
      await page.evaluate((at) => {
        const root = document.querySelector('[role=textbox]');
        root.focus();
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        let left = at;
        let node = walker.nextNode();
        while (node && left > node.data.length) {
          left -= node.data.length;
          node = walker.nextNode();
        }
        document.getSelection().collapse(node ?? root.firstElementChild, node ? left : 0);
      }, offset);
      await pause();
    };
    const toggle = async (name, on) => {
      if (COLOURS[name]) {
        await page.locator('[data-tool=color]').click();
        const [property, value] = COLOURS[name];
        await page.locator(`[data-tool="${property}:${on ? value : 'none'}"]`).click();
      } else {
        await page.locator(`[data-tool=${name}]`).click();
      }
      await pause();
    };
    /** Compared with every colour written the same way, whichever was picked. */
    const plain = (html) => html.replace(/<span style="(color|background-color):[^"]+">/g, '<span $1>');
    const wrap = (name, text) => `${STYLES[name][0]}${text}${STYLES[name][1]}`;

    for (const name of Object.keys(STYLES)) {
      for (const [place, body, at, left, right] of [
        ['start', '<p>one</p>', 0, '', 'one'],
        ['middle', '<p>onetwo</p>', 3, 'one', 'two'],
        ['end', '<p>one</p>', 3, 'one', ''],
        ['an empty line', '', 0, '', ''],
      ]) {
        test(`${name} on, then a space, at ${place}`, async () => {
          await open(body);
          await caret(at);
          await toggle(name, true);
          await type(' x y');
          assert.equal(plain(await value()), `<p>${left}${wrap(name, ' x y')}${right}</p>`);
        });
        test(`${name} on, then punctuation, at ${place}`, async () => {
          await open(body);
          await caret(at);
          await toggle(name, true);
          await type(', x');
          assert.equal(plain(await value()), `<p>${left}${wrap(name, ', x')}${right}</p>`);
        });
      }

      const held = COLOURS[name] ? `<span style="${COLOURS[name].join(':')}">` : STYLES[name][0];
      test(`${name} off, then a space, after and inside a formatted word`, async () => {
        for (const [at, wanted] of [
          [3, `<p>${wrap(name, 'one')} x y</p>`],
          [1, `<p>${wrap(name, 'o')} x y${wrap(name, 'ne')}</p>`],
        ]) {
          await open(`<p>${held}one${STYLES[name][1]}</p>`);
          await caret(at);
          await toggle(name, false);
          await type(' x y');
          assert.equal(plain(await value()), wanted);
        }
      });

      test(`${name} on, then Enter: the next line has it`, async () => {
        await open('<p>one</p>');
        await caret(3);
        await toggle(name, true);
        await type('\n x');
        assert.equal(plain(await value()), `<p>one</p><p>${wrap(name, ' x')}</p>`);
      });

      for (const on of [true, false]) {
        test(`${name} ${on ? 'on' : 'off'}, then a word from an input method`, async () => {
          await open(on ? '<p>one</p>' : `<p>${held}one${STYLES[name][1]}</p>`);
          await caret(3);
          await toggle(name, on);
          if (engine === 'chromium') {
            const session = await page.context().newCDPSession(page);
            for (const text of ['に', 'にほ', 'にほん']) {
              await session.send('Input.imeSetComposition', { text, selectionStart: text.length, selectionEnd: text.length });
              await pause();
            }
            await session.send('Input.insertText', { text: '日本' });
          } else {
            // No driver can run an input method here, so this is its events and its edits.
            await page.evaluate(async () => {
              const root = document.querySelector('[role=textbox]');
              const say = (type, data) => root.dispatchEvent(new CompositionEvent(type, { data, bubbles: true }));
              const { startContainer: text, startOffset: from } = document.getSelection().getRangeAt(0);
              say('compositionstart', '');
              let length = 0;
              for (const data of ['に', 'にほ', '日本']) {
                text.replaceData(from, length, data);
                length = data.length;
                document.getSelection().collapse(text, from + length);
                await new Promise((resolve) => setTimeout(resolve, 20));
                root.dispatchEvent(new InputEvent('input', { inputType: 'insertCompositionText', data, isComposing: true, bubbles: true }));
              }
              say('compositionend', '日本');
            });
          }
          await type(' x');
          assert.equal(
            plain(await value()),
            on ? `<p>one${wrap(name, '日本 x')}</p>` : `<p>${wrap(name, 'one')}日本 x</p>`,
          );
        });
      }
    }

    test('a sentence with words formatted along the way', async () => {
      await open('');
      await caret(0);
      await type('plain');
      await toggle('bold', true);
      await type(' bold');
      await toggle('italic', true);
      await type(' both');
      await toggle('bold', false);
      await toggle('italic', false);
      await type(' after');
      assert.equal(await value(), '<p>plain<strong> bold<em> both</em></strong> after</p>');
    });

    test('ordinary typing writes ordinary spaces, and keeps two in a row', async () => {
      await open('');
      await caret(0);
      await type('one two  three ');
      assert.equal(await value(), '<p>one two &nbsp;three </p>');
    });

    test('space around stored markup is not shown, and is not an edit', async () => {
      const stored = '<p>\n  one\n  two <strong> three</strong>\n</p>\n\n<ul>\n  <li>a</li>\n</ul>\n<pre>x\n  y</pre>';
      await open(stored);
      assert.equal(
        await page.evaluate(() => document.querySelector('[role=textbox]').innerHTML),
        '<p>one two <strong>three</strong></p><ul><li>a</li></ul><pre>x\n  y</pre>',
      );
      assert.equal(await value(), stored);
    });
  });
}
