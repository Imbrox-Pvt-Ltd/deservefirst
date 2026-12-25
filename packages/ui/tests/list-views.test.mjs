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
  { id: 'mine', name: 'Mine', query: 'soup', shared: false, sort: { field: 'name', direction: 'desc' } },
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

test('an own view brings its order, until another is chosen', () => {
  const next = after('savedViewId=mine', (state) => {
    assert.deepEqual(state.query.sort, { field: 'name', direction: 'desc' });
    state.setSort({ field: 'name', direction: 'asc' });
  });
  assert.deepEqual([next.get('savedViewId'), next.get('order')], ['mine', 'name asc']);
  after('savedViewId=mine&order=name+asc', (state) => {
    assert.equal(state.query.sort.direction, 'asc');
    state.setText('x');
  });
});

test("the list's own order can be chosen over the one of a view", () => {
  const next = after('savedViewId=mine', (state) => state.setSort(null));
  assert.equal(next.get('order'), '');
  const kept = after('savedViewId=mine&order=', (state) => {
    assert.equal(state.query.sort, null);
    state.setText('pea');
  });
  assert.equal(kept.get('order'), '');
});

test('the order of one view does not go along to another', () => {
  for (const address of ['savedViewId=mine', 'savedViewId=mine&order=name+asc', 'order=name+asc']) {
    for (const to of ['all', 'mine']) assert.equal(after(address, (state) => state.selectView(to)).get('order'), null);
  }
});

test('two changes made before the page has answered both count', () => {
  let went = after('query=letters&after=c1', (state) => {
    state.setFilter({ field: 'tag', operator: ':', value: 'soup' });
    state.setSort({ field: 'title', direction: 'asc' });
  });
  assert.deepEqual([went.get('query'), went.get('order'), went.get('after')], ['tag:soup letters', 'title asc', null]);

  went = after('', (state) => {
    state.selectView('hidden');
    state.setText('pea');
  });
  assert.deepEqual([went.get('savedViewId'), went.get('query')], ['hidden', 'status:hidden pea']);
});
