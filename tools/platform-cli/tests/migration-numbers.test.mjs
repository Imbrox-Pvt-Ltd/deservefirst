/**
 * Platform CLI · tests/migration-numbers.test.mjs
 * Two branches that both took the next number are caught before a database is.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { migrationFaults } from '../../fitness/src/migrations.mjs';

const file = (name, sql) => ({ name, sql });
const names = (...files) => migrationFaults(files).map((fault) => fault.name);

test('a number is used once', () => {
  assert.deepEqual(names(file('0011_menus.sql', 'SELECT 1;'), file('0011_access.sql', 'SELECT 2;')), ['0011_menus.sql']);
});

test('one migration is not there twice, whatever its comments and layout say', () => {
  const twice = [
    file('0011_menus.sql', '-- 0011 · menus\nCREATE TABLE a (\n  id INT\n);\n'),
    file('0012_menus.sql', '-- 0012 · menus, renumbered\nCREATE TABLE a ( id INT );'),
  ];
  assert.deepEqual(names(...twice), ['0012_menus.sql']);
});

test('a file migrate would pass over is named, and a skipped number is no fault', () => {
  assert.deepEqual(names(file('12_menus.sql', 'SELECT 1;')), ['12_menus.sql']);
  assert.deepEqual(names(file('0012_a.sql', 'SELECT 1;'), file('0016_b.sql', 'SELECT 2;')), []);
});
