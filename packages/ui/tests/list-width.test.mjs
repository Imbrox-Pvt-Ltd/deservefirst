/**
 * UI · tests/list-width.test.mjs
 * One long name does not push the rest of a list off its card.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var Table = require('./kit/IndexTable').IndexTable, Filters = require('./kit/IndexFilters').IndexFilters;
  var h = React.createElement, nothing = function () {};
  window.start = function (name) {
    client.createRoot(document.getElementById('app')).render(h('div', { id: 'card' },
      h(Filters, {
        tabs: ['All', 'Visible', 'Hidden'].map(function (content) { return { id: content, content: content }; }),
        onQueryChange: nothing,
        appliedFilters: [{ key: 'blog', label: 'Blog: ' + name, onRemove: nothing }],
        filterChoices: ['Visibility', 'Blog', 'Author'].map(function (label) {
          return { key: label, label: label, options: [{ label: name, value: 'x' }], onSelect: nothing };
        }),
      }),
      h(Table, {
        resourceName: { singular: 'post', plural: 'posts' }, itemCount: 1, selectable: true,
        headings: ['Title', 'Visibility', 'Author', 'Blog', 'Updated'].map(function (title) { return { title: title }; }),
      }, h(Table.Row, { id: '1', position: 0 },
        [name, 'Visible', 'Maya Rao', name, 'Dec 23, 2026'].map(function (value, index) {
          return h(Table.Cell, { key: index }, value);
        })))));
  };
`);

const NAMES = {
  'a title of many words': 'What we learned from a year of letters '.repeat(8),
  'a title with no spaces': 'abcdefghij'.repeat(26),
};

for (const engine of engines) {
  describe(`a list in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    for (const [kind, name] of Object.entries(NAMES)) {
      for (const [width, whole] of [[960, true], [350, false]]) {
        test(`${kind} at ${width} pixels`, async () => {
          const page = await browser.newPage({ viewport: { width: width + 40, height: 800 } });
          await page.setContent(`<!doctype html><style>*{box-sizing:border-box}body{margin:20px}#app{width:${width}px}</style><div id="app"></div>`);
          await page.addStyleTag({ content: styles });
          await page.addScriptTag({ content: script });
          await page.evaluate((text) => window.start(text), name);
          await page.locator('table').waitFor();
          const { card, outside, table } = await page.evaluate(() => {
            const right = (element) => element.getBoundingClientRect().right;
            const card = right(document.getElementById('card'));
            const table = document.querySelector('table');
            const around = [...document.querySelectorAll('#card *')].filter((element) => !table.contains(element));
            return {
              card,
              table: right(table),
              outside: around.filter((element) => right(element) > card + 1).map((element) => element.tagName),
            };
          });
          assert.deepEqual(outside, [], 'nothing around the table is wider than the card');
          // On a phone the table scrolls inside the card instead.
          if (whole) assert.ok(table <= card + 1, `the table ends at ${table}, the card at ${card}`);
          await page.close();
        });
      }
    }
  });
}
