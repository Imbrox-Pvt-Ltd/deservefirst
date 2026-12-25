/**
 * UI · tests/start-art.test.mjs
 * Every step the platform offers has a drawing of its own, and a step from
 * elsewhere still has one.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { EN } from '../src/i18n/en.ts';
import { FR } from '../src/i18n/fr.ts';
import { bundle } from './browser.mjs';

class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
const world = {};
new Function('window', 'MessageChannel', bundle(`
  var StartArt = require('./kit/StartArt').StartArt;
  window.draw = function (name) {
    return require('react-dom/server.browser').renderToStaticMarkup(require('react').createElement(StartArt, { name: name }));
  };
`))(world, StillChannel);

const guide = readFileSync(new URL('../../../apps/api/src/core/platform/setup-guide.ts', import.meta.url), 'utf8');

test('every step has its own drawing, and a name nobody drew gets the plain one', () => {
  const plain = world.draw('nobody-drew-this');
  assert.equal(world.draw(undefined), plain);
  assert.equal(world.draw('constructor'), plain);
  const names = [...guide.matchAll(/\bart: '([^']+)'/g)].map(([, name]) => name);
  assert.ok(names.length >= 9);
  assert.equal(new Set(names.map(world.draw)).size, names.length);
  assert.ok(names.every((name) => world.draw(name) !== plain));
});

test('every word of a step is in both languages', () => {
  const keys = [...guide.matchAll(/'(setup\.\w+\.\w+)'/g)].map(([, key]) => key);
  assert.ok(keys.length >= 27);
  for (const key of keys) assert.ok(EN[key] && FR[key], key);
});
