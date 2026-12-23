/**
 * UI · tests/password-strength.test.mjs
 * The meter's opinions, which are deliberate and easy to get backwards.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { assessPassword } from '../dist/kit/password-strength.js';

test('below the minimum is weak, whatever it contains', () => {
  // A short password full of symbols is still short.
  assert.equal(assessPassword('aB3$x!', 8).level, 'weak');
  assert.equal(assessPassword('P@ss1!', 8).level, 'weak');
});

test('a long plain phrase beats a short complicated one', () => {
  // The point of the whole component. Most meters get this backwards and teach
  // people to write P@ssw0rd! and feel safe.
  const phrase = assessPassword('correct horse battery staple', 8);
  const gibberish = assessPassword('Xk9$mQ2!', 8);

  assert.equal(phrase.level, 'strong');
  assert.notEqual(gibberish.level, 'strong');
});

test('variety cannot lift a short password past weak', () => {
  assert.equal(assessPassword('aB3$', 8).level, 'weak');
});

test('the advice names length before symbols', () => {
  const fair = assessPassword('abcdefghi', 8);
  assert.equal(fair.level, 'fair');
  assert.equal(fair.advice, 'password.advice.phrase');
});

test('an empty value is not judged', () => {
  const empty = assessPassword('', 8);
  assert.equal(empty.advice, '');
});

test('the minimum comes from the caller, so it cannot contradict the server', () => {
  // Twelve characters is weak when the server asks for sixteen.
  assert.equal(assessPassword('abcdefghijkl', 16).level, 'weak');
  assert.equal(assessPassword('abcdefghijkl', 16).advice, 'password.advice.minimum');
});
