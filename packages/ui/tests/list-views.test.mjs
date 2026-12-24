/**
 * UI · tests/list-views.test.mjs
 * What a list is narrowed by, under a view and beyond it.
 *
 * A word typed under "Hidden" used to replace the view's filter in the address,
 * so the list showed everything while the tab still said Hidden.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bundle } from './browser.mjs';

const VIEWS = [
  { id: 'all', name: 'All', query: '', shared: true },
  { id: 'hidden', name: 'Hidden', query: 'status:hidden', shared: true },
];

class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
const world = {};
new Function('window', 'MessageChannel', bundle(`
  var React = require('react');
  window.act = function (address, views, go) {
    var went = null;
    function List() {
      go(require('./templates/use-list-state').useListState({
        searchParams: new URLSearchParams(address), pathname: '/list',
        navigate: function (url) { went = url; },
      }, views));
      return null;
    }
    require('react-dom/server.browser').renderToStaticMarkup(React.createElement(List));
    return went;
  };
`))(world, StillChannel);

const after = (address, act) => new URLSearchParams(world.act(address, VIEWS, act).split('?')[1]);

test('a word typed under a view searches within the view', () => {
  const next = after('savedViewId=hidden', (state) => {
    assert.equal(state.narrowed, false);
    state.setText('letters');
  });
  assert.equal(next.get('savedViewId'), 'hidden');
  assert.match(next.get('query'), /status:hidden/);
  assert.match(next.get('query'), /letters/);
});

test('without its last filter a view that narrows is left', () => {
  const next = after('savedViewId=hidden', (state) => state.removeFilter('status'));
  assert.equal(next.get('savedViewId'), null);
  assert.equal(next.get('query'), null);
});

test('another view does not inherit what was typed under the last one', () => {
  const next = after('query=letters', (state) => {
    assert.equal(state.narrowed, true);
    state.selectView('hidden');
  });
  assert.equal(next.get('savedViewId'), 'hidden');
  assert.equal(next.get('query'), null);
});
