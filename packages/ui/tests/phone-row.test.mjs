/**
 * UI · tests/phone-row.test.mjs
 * What floats leaves the row under it usable, and a phone can keep its views.
 *
 * The save bar covered the title of a settings page, a long success word the
 * way back, and on a phone the buttons that make and save a view were not drawn.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

const script = driver && bundle(`
  var React = require('react'), h = React.createElement, client = require('react-dom/client');
  var Words = require('./i18n/provider').TranslationProvider, Bar = require('./kit/ContextualSaveBar').ContextualSaveBar;
  var Page = require('./kit/Page').Page, Toasts = require('./kit/Toast'), Filters = require('./kit/IndexFilters').IndexFilters;
  var Settings = require('./templates/SettingsScreen').SettingsScreen;
  var nothing = function () {};
  var bar = h(Bar, { saveAction: { onAction: nothing }, discardAction: { onAction: nothing } });
  function Views() {
    var state = React.useState(0), typed = React.useState('');
    window.MADE = window.MADE || [];
    return h(Filters, {
      tabs: ['All', 'Visible', 'Hidden', 'Letters from readers', 'Recipes'].map(function (name, at) {
        return { id: name, content: name, actions: at > 2 ? [{ content: 'Rename view', onAction: function () { window.MADE.push('rename'); } }] : [] };
      }),
      selected: state[0], onSelect: state[1], queryValue: typed[0], onQueryChange: typed[1],
      onCreateView: function () { window.MADE.push('create'); }, onCancel: nothing,
      sort: { options: [{ id: 'a', label: 'Title' }], selected: null, direction: 'asc', onChange: nothing },
    });
  }
  var parts = {
    settings: function () {
      return h(Settings, {
        activeSection: 'general', title: 'Metafields and metaobjects', storeName: 'S', storeCount: 1, organizationName: 'O',
        sectionHref: function () { return '#'; }, onNavigate: nothing, listHref: '#', onList: nothing,
        parent: window.PARENT ? { title: 'Users', href: '#', onGo: nothing } : undefined,
      }, bar);
    },
    page: function () {
      return h(Page, { title: 'Pied de page', backAction: { content: 'Menus', url: '#' }, moreActions: [{ content: 'Delete' }] }, 'x');
    },
    views: Views,
  };
  window.start = function (name) {
    client.createRoot(document.getElementById('app')).render(h(Words, { locale: 'fr' },
      h('div', { className: 'df-shell' }, h(parts[name]), h(Toasts.ToastHost))));
  };
  window.say = Toasts.toast;
`);

for (const engine of engines) {
  describe(`above the row in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    const open = async (name, width, parent = false) => {
      const page = await browser.newPage({ viewport: { width, height: 800 } });
      await page.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:0}</style><div id="app"></div>');
      await page.addStyleTag({ content: styles });
      await page.addScriptTag({ content: script });
      await page.evaluate(([part, within]) => { window.PARENT = within; window.start(part); }, [name, parent]);
      await page.locator('#app > *').waitFor();
      return page;
    };
    const covers = (page, over, under) => page.evaluate(([a, b]) => {
      const [one, two] = [document.querySelector(a), document.querySelector(b)].map((node) => node.getBoundingClientRect());
      return one.left < two.right && two.left < one.right && one.top < two.bottom && two.top < one.bottom;
    }, [over, under]);

    test('the save bar covers neither the title of a settings page nor the way back', async () => {
      for (const width of [1440, 1280, 1100, 390]) {
        for (const parent of [false, true]) {
          const page = await open('settings', width, parent);
          await page.locator('.df-savebar').waitFor();
          assert.equal(await covers(page, '.df-savebar', '.df-settings__title'), false, `title at ${width}`);
          assert.equal(await covers(page, '.df-savebar', '.df-settings__up'), false, `back at ${width}`);
          await page.close();
        }
      }
    });

    test('a long success word on a phone leaves the way back and the menu free', async () => {
      const page = await open('page', 390);
      await page.evaluate(() => window.say('La navigation de votre boutique en ligne est à jour, dans toutes ses langues.'));
      await page.locator('.df-toast').waitFor();
      assert.equal(await covers(page, '.df-toast', '.df-page__back'), false);
      assert.equal(await covers(page, '.df-toast', '.df-page__actions'), false);
      await page.close();
    });

    test('on a phone a view can be made, renamed and saved, and the open one is in sight', async () => {
      const page = await open('views', 390);
      const fits = async () => {
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390);
        const outside = await page.locator('.df-filters button:visible:not([role=tab])').evaluateAll((all) =>
          all.map((node) => node.getBoundingClientRect()).filter(({ left, right }) => left < 0 || right > 390).length);
        assert.equal(outside, 0);
      };
      await fits();
      const [create] = await page.locator('.df-filters__tabs .df-filters__manage button').all();
      await create.click();
      await page.getByRole('tab', { name: 'Recipes' }).evaluate((tab) => tab.click());
      await page.waitForTimeout(60);
      const seen = await page.evaluate(() => {
        const row = document.querySelector('[role=tablist]').getBoundingClientRect();
        const tab = document.querySelector('[role=tab][aria-selected=true]').getBoundingClientRect();
        return tab.left >= row.left - 1 && tab.right <= row.right + 1;
      });
      assert.equal(seen, true, 'the open view is in sight');
      await fits();
      await page.locator('.df-filters__manage [aria-haspopup=menu]').click();
      await page.getByRole('menuitem', { name: 'Rename view' }).click();
      await page.locator('.df-filters__row > button').first().click();
      await page.locator('.df-filters input').fill('soup');
      await page.waitForTimeout(500);
      await fits();
      await page.locator('.df-filters__save button').click();
      assert.deepEqual(await page.evaluate(() => window.MADE), ['create', 'rename', 'create']);
      await page.close();
    });
  });
}
