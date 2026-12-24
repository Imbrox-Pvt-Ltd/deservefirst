/**
 * UI · tests/box-edges.test.mjs
 * A box draws the edges it is asked for, and no others.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bundle } from './browser.mjs';

class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
const world = {};
new Function('window', 'MessageChannel', bundle(`
  var React = require('react'), Box = require('./kit/Box').Box;
  window.draw = function (props) { return require('react-dom/server.browser').renderToStaticMarkup(React.createElement(Box, props)); };
`))(world, StillChannel);

test('a line under a row is a line, not a frame around it', () => {
  const row = world.draw({ borderBlockEndWidth: '025', borderColor: 'border' });
  assert.match(row, /border-block-end-width:1px/);
  assert.doesNotMatch(row, /border-width/);
});

test('a colour alone still draws all four, and a named width stays beside an edge', () => {
  assert.match(world.draw({ borderColor: 'border' }), /border-width:1px/);
  assert.match(world.draw({ borderWidth: '025', borderColor: 'brand' }), /border-width:1px/);
  assert.match(world.draw({ borderWidth: 1, borderBlockEndWidth: '050' }), /border-width:1px.*border-block-end-width:2px/);
});
