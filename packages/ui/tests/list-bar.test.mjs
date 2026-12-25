/**
 * UI · tests/list-bar.test.mjs
 * The bar above a list: its views, its field, its columns and its order.
 *
 * The list here is the real template over a real address, without a server: the
 * rows do not matter, what the address says does.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), h = React.createElement;
  var useListState = require('./templates/use-list-state').useListState;
  var ListScreen = require('./templates/ListScreen').ListScreen;
  var kept = 0;
  window.calls = [];
  window.address = [];
  /** How long the page keeps its old address after it was sent to another. */
  window.late = 0;
  function App() {
    var views = React.useState([
      { id: 'all', name: 'All', query: '', shared: true }, { id: 'hidden', name: 'Hidden', query: 'status:hidden', shared: true },
    ]), own = views[0], setOwn = views[1];
    var at = React.useState(window.startsAt || ''), search = at[0], setSearch = at[1];
    var state = useListState({
      searchParams: new URLSearchParams(search), pathname: '/list',
      navigate: function (url, how) {
        window.address.push((how.replace ? 'replace ' : 'push ') + decodeURIComponent(url).replace(/\\+/g, ' '));
        setTimeout(function () { setSearch(url.split('?')[1] || ''); }, window.late);
      },
    }, own);
    var choice = function (key, label, values) {
      return { key: key, label: label, options: values.map(function (value) { return { label: value, value: value.toLowerCase() }; }),
        onSelect: function (value) { state.setFilter({ field: key, operator: ':', value: value }); } };
    };
    var done = function (what) { window.calls.push(what); return Promise.resolve({ ok: true }); };
    return h('div', { className: 'df-main' }, h(ListScreen, {
      title: 'Posts', resourceName: { singular: 'post', plural: 'posts' }, views: own, state: state,
      defaultSort: { field: 'updatedAt', direction: 'desc' },
      columns: ['title', 'author', 'updatedAt'].map(function (id) {
        return { id: id, title: { title: 'Title', author: 'Author', updatedAt: 'Updated' }[id], sortable: id !== 'author', render: function (row) { return row[id]; } };
      }),
      connection: { nodes: [{ id: '1', title: 'Linen', author: 'Ada', updatedAt: 'today' }], pageInfo: {} },
      filterChoices: [choice('status', 'Visibility', ['Visible', 'Hidden']), choice('tag', 'Tag', ['Garden', 'Hidden gem', 'Soup'])],
      viewActions: {
        create: function (name, query) {
          var view = { id: 'v' + ++kept, name: name, query: query, shared: false };
          setOwn(function (now) { return now.concat(view); });
          return done(['create', name, query]).then(function () { return { ok: true, view: view }; });
        },
        save: function (id, query) {
          setOwn(function (now) { return now.map(function (view) { return view.id === id ? Object.assign({}, view, { query: query }) : view; }); });
          return done(['save', id, query]);
        },
        rename: function (id, name) {
          setOwn(function (now) { return now.map(function (view) { return view.id === id ? Object.assign({}, view, { name: name }) : view; }); });
          return done(['rename', id, name]);
        },
        duplicate: function (id, name) { return done(['duplicate', id, name]).then(function () { return { ok: true, view: { id: id } }; }); },
        remove: function (id) {
          setOwn(function (now) { return now.filter(function (view) { return view.id !== id; }); });
          return done(['remove', id]);
        },
      },
    }));
  }
  window.start = function (search) {
    window.startsAt = search;
    require('react-dom/client').createRoot(document.getElementById('app')).render(h(App));
  };
`);

for (const engine of engines) {
  describe(`the bar above a list in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    let page;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    const open = async (search = '', width = 1100) => {
      await page?.close();
      page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:0}</style><div id="app"></div>');
      await page.addStyleTag({ content: styles });
      await page.addScriptTag({ content: script });
      await page.evaluate((text) => window.start(text), search);
      await page.locator('table').waitFor();
    };
    const box = () => page.getByRole('combobox');
    const option = (name) => page.getByRole('option', { name, exact: true });
    const view = () => page.getByRole('button', { name: /^View: / });
    const item = (name) => page.locator('[role^="menuitem"]').filter({ hasText: new RegExp(`^${name}$`) });
    const went = () => page.evaluate(() => window.address.at(-1));
    const calls = () => page.evaluate(() => window.calls);
    const arrived = (address) => page.waitForFunction((to) => window.address.at(-1) === to, address);

    for (const width of [1100, 390]) {
      test(`a filter is added, changed and taken off in the field at ${width}`, async () => {
        await open('', width);
        await box().click();
        await option('Visibility').click();
        await option('Hidden').click();
        await arrived('replace /list?query=status:hidden');
        assert.equal(await box().evaluate((element) => element === document.activeElement), true, 'the focus stays in the field');

        await page.getByRole('button', { name: 'Visibility: Hidden', exact: true }).waitFor();
        const field = await page.locator('.df-filterfield').boundingBox();
        assert.ok(field.height < 40, `one chip and an empty box share a line, ${field.height}`);

        await page.getByRole('button', { name: 'Visibility: Hidden', exact: true }).click();
        await item('Visible').click();
        await arrived('replace /list?query=status:visible');

        await page.getByRole('button', { name: 'Remove Visibility: Visible' }).click();
        await arrived('replace /list');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      });

      test(`a view is made, renamed, saved over and deleted from the picker at ${width}`, async () => {
        await open('query=soup', width);
        await view().click();
        await item('Save as new view').click();
        await page.getByRole('textbox', { name: 'Name' }).fill('Soups');
        await page.getByRole('dialog').getByRole('button', { name: 'Create view' }).click();
        await arrived('push /list?savedViewId=v1');
        await page.getByRole('button', { name: 'View: Soups' }).waitFor();

        await view().click();
        await item('Rename view').click();
        await page.getByRole('textbox', { name: 'Name' }).fill('Teas');
        await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
        await page.getByRole('button', { name: 'View: Teas' }).waitFor();

        await box().fill('tea');
        await arrived('replace /list?savedViewId=v1&query=tea');
        await page.getByRole('button', { name: 'Save', exact: true }).click();
        await item('Update view').click();
        await page.waitForFunction(() => window.calls.length === 3);

        await view().click();
        await item('Duplicate view').click();
        await page.getByRole('dialog').getByRole('button', { name: 'Create view' }).click();
        await page.waitForFunction(() => window.calls.length === 4);

        await view().click();
        await item('Delete view').click();
        await page.getByRole('dialog').getByRole('button', { name: 'Delete view' }).click();
        await arrived('push /list');
        assert.deepEqual(await calls(), [
          ['create', 'Soups', 'soup'], ['rename', 'v1', 'Teas'], ['save', 'v1', 'tea'], ['duplicate', 'v1', 'Teas copy'], ['remove', 'v1'],
        ]);
      });
    }

    test('typing searches, and offers the filter it may have meant in its place', async () => {
      await open();
      await box().pressSequentially('hid');
      assert.deepEqual(await page.getByRole('option').allTextContents(), ['Visibility: Hidden', 'Tag: Hidden gem']);
      await arrived('replace /list?query=hid');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
      await arrived('replace /list?query=status:hidden');
      assert.equal(await box().inputValue(), '');
    });

    test('a space between two words stays while the first is being searched for', async () => {
      await open();
      await box().pressSequentially('pea ');
      await arrived('replace /list?query=pea');
      await page.waitForTimeout(100);
      await page.keyboard.type('soup');
      await arrived('replace /list?query=pea soup');
      assert.equal(await box().inputValue(), 'pea soup');
    });

    test('a word is not lost when a filter is chosen before the rows arrive', async () => {
      await open();
      await page.evaluate(() => { window.late = 600; });
      await box().pressSequentially('pea');
      await box().click();
      await option('Tag').click();
      await option('Soup').click();
      await arrived('replace /list?query=tag:soup pea');
    });

    test('Reset puts the list back to its view, also what was only just typed', async () => {
      await open('savedViewId=hidden&query=status:hidden pea');
      await box().pressSequentially('s');
      await page.getByRole('button', { name: 'Reset view' }).click();
      await arrived('push /list?savedViewId=hidden');
      await page.waitForTimeout(400);
      assert.equal(await went(), 'push /list?savedViewId=hidden');
      assert.equal(await box().inputValue(), '');
    });

    test('Escape closes one thing at a time and the keyboard reaches a value', async () => {
      await open();
      await box().focus();
      for (const key of ['ArrowDown', 'ArrowDown', 'ArrowDown', 'Enter']) await page.keyboard.press(key);
      assert.deepEqual(await page.getByRole('option').allTextContents(), ['Garden', 'Hidden gem', 'Soup']);
      await page.keyboard.press('Escape');
      assert.equal(await page.getByRole('option').count(), 0);
      assert.equal(await box().getAttribute('aria-expanded'), 'false');
    });

    test('columns are chosen at the end of the bar, one after another, and the name stays', async () => {
      await open();
      await page.evaluate(() => { window.late = 300; });
      await page.getByRole('button', { name: 'Columns' }).click();
      await item('Author').click();
      await item('Updated').click();
      await arrived('replace /list?selectedColumns=title');
      await item('Title').click({ force: true });
      assert.equal(await went(), 'replace /list?selectedColumns=title');
      await page.waitForFunction(() => document.querySelectorAll('thead th').length === 1);
    });

    test('a head sorts, and says so also for the order nobody chose', async () => {
      await open();
      const updated = page.getByRole('columnheader', { name: 'Updated' });
      assert.equal(await updated.getAttribute('aria-sort'), 'descending');
      await updated.getByRole('button').click();
      await arrived('replace /list?order=updatedAt asc');
      await page.getByRole('columnheader', { name: 'Title' }).getByRole('button').click();
      await arrived('replace /list?order=title asc');
      assert.equal(await page.getByRole('button', { name: 'Sort', exact: true }).count(), 0, 'no button beside the heads');
    });

    test('a phone has no heads to press, so the bar sorts', async () => {
      await open('', 390);
      await page.getByRole('button', { name: 'Sort', exact: true }).click();
      await item('Title').click();
      await arrived('replace /list?order=title desc');
      await page.getByRole('button', { name: 'Sort', exact: true }).click();
      await item('Default order').click();
      await arrived('replace /list');
    });
  });
}
