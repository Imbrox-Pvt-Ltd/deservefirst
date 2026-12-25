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

const rowsScript = driver && bundle(`
  var React = require('react'), client = require('react-dom/client');
  var Table = require('./kit/IndexTable').IndexTable;
  var h = React.createElement;
  window.start = function (names) {
    client.createRoot(document.getElementById('app')).render(h(Table, {
      resourceName: { singular: 'post', plural: 'posts' }, itemCount: names.length, selectable: true,
      headings: [{ title: 'Title', grows: true }, { title: 'Author' }, { title: 'Updated' }],
    }, names.map(function (name, at) {
      return h(Table.Row, { key: at, id: String(at), position: at },
        h(Table.Cell, { asHeader: true, lines: 1 }, h('a', { href: '#' }, name)),
        h(Table.Cell, null, 'Maya Rao'), h(Table.Cell, null, 'Dec 23, 2026'));
    })));
  };
`);

for (const engine of engines) {
  describe(`the rows of a list in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    const draw = async (width) => {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:0}</style><div class="df-main"><div id="app"></div></div>');
      await page.addStyleTag({ content: styles });
      await page.addScriptTag({ content: rowsScript });
      await page.evaluate((names) => window.start(names), ['Letters', ...Object.values(NAMES)]);
      await page.locator('table').waitFor();
      return page;
    };

    test('are 38 pixels high whatever their names, and the pointer shows the rest of a cut one', async () => {
      const page = await draw(1000);
      const heights = await page.locator('tbody tr').evaluateAll((rows) => rows.map((row) => row.getBoundingClientRect().height));
      assert.deepEqual(heights, [38, 38, 38]);
      const value = page.locator('tbody th .df-table__value');
      await value.nth(1).hover();
      assert.equal(await value.nth(1).getAttribute('title'), NAMES['a title of many words']);
      await value.nth(0).hover();
      assert.equal(await value.nth(0).getAttribute('title') || '', '', 'a whole one says it once');
      await page.close();
    });

    test('keep a short column as short, and the name its share', async () => {
      const page = await draw(1000);
      const widths = await page.locator('thead th').evaluateAll((cells) => cells.map((cell) => cell.getBoundingClientRect().width));
      assert.ok(widths[1] >= 430 && widths[1] <= 470, `the name has ${widths[1]}`);
      await page.close();
    });

    test('show the whole name on a phone', async () => {
      const page = await draw(390);
      const cut = await page.locator('tbody th .df-table__value').evaluateAll((values) => values.map((value) => value.scrollWidth > value.clientWidth + 1));
      assert.deepEqual(cut, [false, false, false]);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      await page.close();
    });
  });
}
