/**
 * Contracts · tests/password.test.mjs
 * One rule for a password, and what counts as one of the most used.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, isCommonPassword, passwordProblem } from '../dist/password.js';

test('length is counted at both ends', () => {
  assert.equal(passwordProblem('q!7'.repeat(20).slice(0, PASSWORD_MIN_LENGTH - 1)), 'tooShort');
  assert.equal(passwordProblem('brown bread!'), null);
  assert.equal(passwordProblem('brown bread '.repeat(20)), 'tooLong');
  assert.ok(PASSWORD_MAX_LENGTH > PASSWORD_MIN_LENGTH);
});

test('the most used passwords are refused, with the usual additions', () => {
  for (const password of [
    'password1234', 'Password1234!', 'P@ssw0rd1234', 'p455w0rd!!!!', 'passwordpassword', '2024password!!',
    '123456789012', '987654321098', 'qwertyuiop12', 'azertyuiop12', '1qaz2wsx3edc', 'welcome12345',
    'iloveyou2024', 'motdepasse123', 'abcabcabcabc', 'aaaaaaaaaaaaaaaa', 'abababababab',
  ]) assert.equal(passwordProblem(password), 'common', password);
});

test('several words are a phrase, whichever words they are', () => {
  for (const password of [
    'a-perfectly-fine-passphrase', 'correct horse battery staple', 'my password is long',
    'summer rain in paris', '482915736402', 'xkcd-9482-zzqp',
  ]) assert.equal(isCommonPassword(password), false, password);
});

test('the address is not a password', () => {
  assert.equal(passwordProblem('marcus-in-the-garden', { email: 'marcus@example.test' }), 'email');
  assert.equal(passwordProblem('jo-in-the-garden', { email: 'jo@example.test' }), null, 'too short to mean anything');
});
