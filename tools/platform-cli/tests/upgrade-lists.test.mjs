/**
 * Platform CLI · tests/upgrade-lists.test.mjs
 * A theme file named twice, and a migration an early `db:sync` would stop, are
 * caught by `platform check` and not by a customer's upgrade.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { namedTwice, notAdoptable } from '../../fitness/src/upgrades.mjs';

test('a shipped file stands in its list once, however its ids are laid out', () => {
  const list = (...rows) => `export const SHIPPED = {\n${rows.join('\n')}\n};\n`;
  const one = "  'snippets/comments.liquid': ['aa'],";
  const other = "  'snippets/comments.liquid': [\n    'bb',\n  ],";
  assert.deepEqual(namedTwice(list(one, other)), [{ name: 'snippets/comments.liquid', line: 3 }]);
  assert.deepEqual(namedTwice(list(one, "  'snippets/post-card.liquid': ['aa'],")), []);
});

test('a migration that adds a column or an index is in the adopt list', () => {
  const adopt = "const ADOPTABLE = new Set([\n  '0003',\n  '0020',\n]);";
  const missing = (name, sql) => notAdoptable([{ name, sql }], adopt);
  const column = 'ALTER TABLE `files` ADD COLUMN `cleaned` INT NULL;';
  assert.deepEqual(missing('0040_cleaned.sql', column), ['0040_cleaned.sql']);
  assert.deepEqual(missing('0041_index.sql', 'ALTER TABLE `files`\n  ADD UNIQUE KEY `u` (`a`);'), ['0041_index.sql']);
  assert.deepEqual(missing('0042_index.sql', 'CREATE INDEX `i` ON `files` (`a`);'), ['0042_index.sql']);
  assert.deepEqual(missing('0020_known.sql', column), []);
  assert.deepEqual(missing('0002_marked.sql', column), [], 'recorded by hand, never run there');
  assert.deepEqual(missing('0043_words.sql', `-- ${column}\nUPDATE \`files\` SET \`a\` = 1;`), []);
});

test('a list the rule cannot read is a fault, not a pass', () => {
  assert.equal(notAdoptable([], 'const OTHER = [];'), null);
});
