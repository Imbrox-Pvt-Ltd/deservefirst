/**
 * Core · tests/failed-statement.test.mjs
 * A failed statement says where it failed and nothing of what was in it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { inspect } from 'node:util';

import { shapeOf, withoutValues } from '../../../dist/core/database/index.js';

const fail = (sql, filled, code, errno, sentence) =>
  withoutValues(Object.assign(new Error(sentence), { code, errno, sqlState: 'HY000', sql: filled, sqlMessage: sentence }), sql);

test('the code, the table and the index stay, and the values go', () => {
  const error = fail(
    'INSERT INTO `users` (`id`, `email`, `password_hash`) VALUES (?, ?, ?)',
    "INSERT INTO `users` (`id`, `email`, `password_hash`) VALUES ('u-secret', 'ann@secret.test', 'scrypt$secret')",
    'ER_DUP_ENTRY', 1062, "Duplicate entry 'ann@secret.test' for key 'uq_users_email'",
  );
  assert.equal(
    error.message,
    'ER_DUP_ENTRY (1062) · table users, key uq_users_email · INSERT INTO `users` (`id`, `email`, `password_hash`) VALUES (?, …)',
  );
  assert.equal(error.code, 'ER_DUP_ENTRY');
  assert.match(error.stack, /failed-statement\.test\.mjs/, 'and where in our code it was asked');
  assert.doesNotMatch(inspect(error, { showHidden: true, depth: 9 }), /secret/);
});

test('nothing of a value is taken for a name, whatever it says', () => {
  for (const value of [
    "x' for key 'secret", "secret' at row 1", "it's\n    at secret (secret.js:1:1)", "CONSTRAINT `secret`", "secret for column secret",
  ]) {
    for (const sentence of [`Duplicate entry '${value}' for key 'uq_a'`, `Incorrect integer value: '${value}' for column \`d\`.\`t\`.\`c\` at row 1`,
      `You have an error in your SQL syntax near '${value}' at line 1`, value]) {
      const error = fail('UPDATE t SET a = ? WHERE id = ?', `UPDATE t SET a = '${value}'`, 'ER_X', 1, sentence);
      assert.doesNotMatch(inspect(error, { depth: 9 }), /secret/, sentence);
    }
  }
});

test('a constraint is named', () => {
  for (const [sentence, name] of [
    ['CONSTRAINT `amount_ok` failed for `shop`.`orders`', 'amount_ok'],
    ["Check constraint 'amount_ok' is violated.", 'amount_ok'],
    ['Cannot add or update a child row: a foreign key constraint fails (`shop`.`orders`, CONSTRAINT `fk_store` FOREIGN KEY (`store_id`) REFERENCES `stores` (`id`))', 'fk_store'],
  ]) assert.match(fail('INSERT INTO orders (a) VALUES (?)', '', 'ER_X', 1, sentence).message, new RegExp(`table orders, constraint ${name} `));
});

test('a statement written out loses its values too', () => {
  assert.equal(
    shapeOf("INSERT INTO `t1` (`a`)\n VALUES ('it''s \\' secret', 12, -3.5, 0xFF), ('b', 1, 2, 3) -- `h1`"),
    'INSERT INTO `t1` (`a`) VALUES (?, …), … -- `h1`',
  );
  assert.equal(shapeOf("SELECT * FROM t WHERE a = 'cut off"), 'SELECT * FROM t WHERE a = ?');
  assert.ok(shapeOf(`SELECT ${'a, '.repeat(1000)}`).length <= 401);
});

test('a sentence that never quotes a value stays whole', () => {
  assert.equal(
    fail('ALTER TABLE users ADD COLUMN a INT', '', 'ER_DUP_FIELDNAME', 1060, "Duplicate column name 'a'").message,
    "ER_DUP_FIELDNAME (1060) · Duplicate column name 'a' · table users · ALTER TABLE users ADD COLUMN a INT",
  );
});

test('an error the database did not send is left as it is', () => {
  const refused = Object.assign(new Error('connect ECONNREFUSED 127.0.0.1:3306'), { code: 'ECONNREFUSED' });
  assert.equal(withoutValues(refused, 'SELECT 1'), refused);
  assert.equal(refused.message, 'connect ECONNREFUSED 127.0.0.1:3306');
});
