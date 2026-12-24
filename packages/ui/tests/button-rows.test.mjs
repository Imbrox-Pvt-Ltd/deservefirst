/**
 * UI · tests/button-rows.test.mjs
 * A row of buttons goes on to a second line; it never runs off a phone.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { bundle, driver, engines, launch, styles } from './browser.mjs';

// The buttons over a blog post, in French, and the one that saves it.
const WORDS = ['Enregistrer', 'Aperçu', 'Gérer les commentaires', 'Dupliquer', 'Supprimer l’article'];

const ROWS = `
  var React = require('react');
  var Page = require('./kit/Page').Page, Group = require('./kit/ButtonGroup').ButtonGroup;
  var Bar = require('./kit/ContextualSaveBar').ContextualSaveBar, Button = require('./kit/Button').Button;
  var Provider = require('./i18n/provider').TranslationProvider;
  var h = React.createElement, nothing = function () {};
  var action = function (content) { return { content: content, onAction: nothing }; };
  var rows = {
    'a page header': function (words) {
      return h(Page, { title: 'Un article', primaryAction: action(words[0]), secondaryActions: words.slice(1).map(action) });
    },
    'a button group': function (words) {
      return h(Group, null, words.map(function (word) { return h(Button, { key: word }, word); }));
    },
    'the save bar': function () {
      return h(Bar, { saveAction: action(''), discardAction: action('') });
    },
  };
  var draw = function (name, words) { return h(Provider, { locale: 'fr-CA' }, rows[name](words)); };
`;
const NAMES = ['a page header', 'a button group', 'the save bar'];

test('no row of buttons is held to one line', () => {
  // The server renderer opens a channel it never closes, and the run would wait for it.
  class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
  const world = {};
  new Function('window', 'MessageChannel', bundle(`${ROWS}
    window.html = function (name, words) {
      return require('react-dom/server.browser').renderToStaticMarkup(draw(name, words));
    };
  `))(world, StillChannel);
  for (const name of NAMES) {
    const html = world.html(name, WORDS);
    assert.match(html, /<button/, `${name} draws its buttons`);
    // The nearest row around each button, which is what decides if it may wrap.
    const before = html.slice(0, html.indexOf('<button'));
    const rows = [...before.matchAll(/flex-wrap:(\w+)/g)];
    assert.equal(rows.at(-1)?.[1], 'wrap', name);
  }
});

const script = driver && bundle(`${ROWS}
  window.start = function (name, words) {
    require('react-dom/client').createRoot(document.getElementById('app')).render(draw(name, words));
  };
`);

for (const engine of engines) {
  describe(`rows of buttons in ${engine}`, { skip: driver ? false : 'DF_PLAYWRIGHT is not set' }, () => {
    let browser;
    before(async () => { browser = await launch(engine); });
    after(() => browser?.close());

    for (const name of NAMES) {
      test(`${name} at 390 pixels`, async () => {
        const page = await browser.newPage({ viewport: { width: 390, height: 800 } });
        await page.setContent('<!doctype html><style>*{box-sizing:border-box}body{margin:16px}</style><div id="app"></div>');
        await page.addStyleTag({ content: styles });
        await page.addScriptTag({ content: script });
        await page.evaluate(([row, words]) => window.start(row, words), [name, WORDS]);
        // Some of them wait in a menu on a phone; what is drawn has to fit.
        const drawn = page.locator('button:visible');
        await drawn.first().waitFor();
        const outside = await drawn.evaluateAll((buttons) =>
          buttons.filter((button) => {
            const { left, right } = button.getBoundingClientRect();
            return left < 0 || right > 390;
          }).map((button) => button.textContent));
        assert.deepEqual(outside, []);
        await page.close();
      });
    }
  });
}
