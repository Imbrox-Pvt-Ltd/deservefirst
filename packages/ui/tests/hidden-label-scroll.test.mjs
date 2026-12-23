/**
 * UI · tests/hidden-label-scroll.test.mjs
 * A label only a screen reader is told does not make the window scroll into nothing.
 *
 * It is placed out of the flow. With no positioned box around it, it stayed
 * where the content put it, two thousand pixels down, while the pane that
 * scrolls that content did not count it: the window grew instead.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var TextField = require('./kit/TextField').TextField, Select = require('./kit/Select').Select;
  var Link = require('./kit/Link').Link, Provider = require('./i18n/provider').TranslationProvider;
  var h = React.createElement, nothing = function () {};
  window.start = function (frame) {
    client.createRoot(document.getElementById('app')).render(
      h('div', { className: frame + '-shell' }, h('div', { style: { height: 56 } }, 'Bar'),
        h('div', { className: frame + '-body' }, h('main', { className: frame + '-main' }, h('div', null,
          h('div', { style: { height: 3000 } }, 'A long post'),
          h(TextField, { label: 'French title', labelHidden: true, value: '', onChange: nothing }),
          h(Select, { label: 'Language', labelHidden: true, value: 'a', onChange: nothing, options: [{ value: 'a', label: 'A' }] }),
          h(Link, { url: '/', external: true }, 'Preview'))))));
  };
`);

for (const engine of engines) {
  describe(`hidden labels in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    for (const frame of ['df', 'dfp']) {
      for (const width of [1280, 390]) {
        test(`${frame} at ${width} pixels: only the pane scrolls`, async () => {
          const page = await browser.newPage({ viewport: { width, height: 800 } });
          await page.setContent('<!doctype html><div id="app"></div>');
          await page.addStyleTag({ content: styles });
          await page.addScriptTag({ content: script });
          await page.evaluate((name) => window.start(name), frame);
          await page.locator('select').waitFor({ state: 'attached' });
          const { pane, windowed } = await page.evaluate(() => ({
            pane: document.querySelector('main').scrollHeight,
            windowed: document.documentElement.scrollHeight - innerHeight,
          }));
          assert.ok(pane > 3000, 'the pane holds the whole post');
          assert.equal(windowed, 0);
          await page.close();
        });
      }
    }
  });
}
