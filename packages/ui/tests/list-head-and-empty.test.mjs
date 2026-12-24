/**
 * UI · tests/list-head-and-empty.test.mjs
 * A list under another screen keeps its own name in the slim row, and says what
 * to do when it has nothing to show.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bundle } from './browser.mjs';

class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
const world = {};
new Function('window', 'MessageChannel', bundle(`
  var React = require('react'), h = React.createElement;
  var draw = require('react-dom/server.browser').renderToStaticMarkup;
  var useListState = require('./templates/use-list-state').useListState;
  var ListScreen = require('./templates/ListScreen').ListScreen;
  var Page = require('./kit/Page').Page;
  var views = [{ id: 'all', name: 'All', query: '' }, { id: 'hidden', name: 'Hidden', query: 'status:hidden' }];
  window.list = function (address, withAction) {
    function List() {
      var state = useListState({ searchParams: new URLSearchParams(address), pathname: '/list', navigate: function () {} }, views);
      return h(ListScreen, {
        title: 'Blogs', resourceName: { singular: 'blog', plural: 'blogs' }, views: views, state: state, columns: [],
        connection: { nodes: [], pageInfo: { hasNextPage: false, hasPreviousPage: false } },
        backAction: { content: 'Posts', url: '/posts' },
        primaryAction: withAction ? { label: 'Add blog', onAction: function () {} } : undefined,
      });
    }
    return draw(h(List));
  };
  window.record = function () {
    return draw(h(Page, { title: 'A letter', backAction: { content: 'Posts', url: '/posts' } }, 'cards'));
  };
`))(world, StillChannel);

const empty = (markup) => markup.slice(markup.indexOf('df-list__empty'));

test('a list with a way back is named in the slim row, once', () => {
  const markup = world.list('', false);
  assert.equal(markup.match(/<h1/g)?.length, 1);
  assert.ok(markup.indexOf('Blogs</h1>') < markup.indexOf('df-page__body'));
  assert.match(markup, /class="df-page__back"[^>]*aria-label="Posts"/);
  assert.doesNotMatch(markup, /df-page__heading|df-page__crumb/);
});

test('a record keeps its name large, under the way back', () => {
  const markup = world.record();
  assert.ok(markup.indexOf('A letter</h1>') > markup.indexOf('df-page__heading'));
  assert.match(markup, /df-page__crumb">Posts</);
});

test('an empty list offers its first action, and only when it has one', () => {
  assert.match(empty(world.list('', true)), /No blogs yet\.[\s\S]*Your blogs will show here\.[\s\S]*Add blog/);
  assert.doesNotMatch(empty(world.list('', false)), /<button/);
});

test('an empty tab says nothing matches, and offers the way out of it', () => {
  const markup = empty(world.list('savedViewId=hidden', true));
  assert.match(markup, /No blogs match these filters\.[\s\S]*Clear filters/);
  assert.doesNotMatch(markup, /Add blog/);
});
