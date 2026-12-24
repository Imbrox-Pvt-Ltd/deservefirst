/**
 * UI · tests/list-phone-table.test.mjs
 * A list stays a table when a phone draws its rows as blocks.
 *
 * Some browsers drop the meaning of a table whose parts are not drawn as one,
 * so every part names itself, and the headings are hidden without being taken
 * away: they are the names of the values.
 * Layer: ui/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { bundle, styles } from './browser.mjs';

class StillChannel { port1 = {}; port2 = { postMessage() {} }; }
const world = {};
new Function('window', 'MessageChannel', bundle(`
  var React = require('react'), h = React.createElement;
  var IndexTable = require('./kit/IndexTable').IndexTable;
  window.markup = require('react-dom/server.browser').renderToStaticMarkup(h(IndexTable, {
    resourceName: { singular: 'post', plural: 'posts' }, itemCount: 1, headings: [{ title: 'Title' }, { title: 'Status' }],
    selectedItemsCount: 0, onSelectionChange: function () {}, promotedBulkActions: [{ content: 'Hide', onAction: function () {} }],
  }, h(IndexTable.Row, { id: 'a', position: 0, selected: false },
    h(IndexTable.Cell, { asHeader: true }, 'Letters'), h(IndexTable.Cell, null, 'Hidden'))));
`))(world, StillChannel);

test('every part of a list says what it is', () => {
  const roles = [...world.markup.matchAll(/<(table|thead|tbody|tr|th|td)\b([^>]*)>/g)].map(([, tag, rest]) => [tag, /role="(\w+)"/.exec(rest)?.[1]]);
  const wanted = { table: ['table'], thead: ['rowgroup'], tbody: ['rowgroup'], tr: ['row'], th: ['columnheader', 'rowheader'], td: ['cell'] };
  assert.ok(roles.length >= 8, world.markup);
  for (const [tag, role] of roles) assert.ok(wanted[tag].includes(role), `<${tag}> is ${role}`);
  assert.ok(roles.some(([, role]) => role === 'rowheader'));
});

test('a value carries the name of its column for a phone, not read out twice', () => {
  assert.match(world.markup, /<span class="df-table__name" aria-hidden="true">Status<\/span>/);
});

test('on a phone the headings are hidden, not removed', () => {
  const rule = /\.df-main \.df-table thead th:not\(\.df-table__pick\),[^{]*\{([^}]*)\}/.exec(styles);
  assert.ok(rule);
  assert.doesNotMatch(rule[1], /display:\s*none/);
});

test('only a cell that is nothing but a state stands beside the name', () => {
  // An address with a state under it needs its column's name and the whole width.
  const beside = [...styles.matchAll(/td:has\(([^)]*df-status[^)]*)\)/g)].map(([, inside]) => inside);
  assert.ok(beside.length > 0);
  for (const inside of beside) assert.equal(inside, '> .df-table__value > .df-status:only-child');
});
