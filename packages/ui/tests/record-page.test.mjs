/**
 * UI · tests/record-page.test.mjs
 * A record's page: the way back, the two columns, and what is behind the dots.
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
  var Page = require('./kit/Page').Page;
  var TextField = require('./kit/TextField').TextField;
  window.page = function (props) { return draw(h(Page, Object.assign({ title: 'A letter' }, props), 'cards')); };
  window.field = function (props) { return draw(h(TextField, Object.assign({ label: 'Title', onChange: function () {} }, props))); };
`))(world, StillChannel);

const back = { content: 'Blogs', url: '/blogs' };

test('the side column starts beside the name, and the name is in the main one', () => {
  const markup = world.page({ backAction: back, aside: 'status' });
  const at = (words) => markup.indexOf(words);
  assert.ok(at('df-page__main') < at('A letter</h1>'));
  assert.ok(at('A letter</h1>') < at('cards'));
  assert.match(markup, /cards<\/div><div class="df-layout__aside">status</);
});

test('the list above the one it leads back to is named first, and both are links', () => {
  const markup = world.page({ backAction: { ...back, above: { content: 'Posts', url: '/posts' } } });
  assert.match(markup, /class="df-page__back" aria-label="Blogs"[^>]*href="\/blogs"/);
  assert.match(markup, /href="\/posts">Posts<\/a><span[^>]*aria-hidden="true">\/<\/span><a[^>]*href="\/blogs">Blogs</);
});

test('a record keeps the rest behind three dots that have a name, a list behind words', () => {
  const more = { moreActions: [{ content: 'Delete' }] };
  const ofIt = (markup) => markup.match(/df-page__more">([\s\S]*?)<\/button>/)[1];
  assert.match(ofIt(world.page({ ...more, backAction: back })), /aria-label="More actions"/);
  assert.match(ofIt(world.page(more)), />More actions</);
});

test('a field says how much of its room is used, only when it is asked to and has a limit', () => {
  assert.match(world.field({ value: 'News', maxLength: 255, showCount: true }), /aria-hidden="true">4\/255</);
  assert.doesNotMatch(world.field({ value: 'News', maxLength: 255 }), /4\/255/);
  assert.doesNotMatch(world.field({ value: 'News', showCount: true }), /df-counted/);
});
