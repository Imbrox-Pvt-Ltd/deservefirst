/**
 * apps/api · tests/session-secret.test.mjs
 * Which session secrets production starts with: no guessable one, and every
 * one a server may reasonably be running with today.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';

import { isGuessable } from '../dist/composition-root.js';

test('what the usual generators make is accepted, down to eight bytes', () => {
  for (let round = 0; round < 200; round += 1) {
    for (const secret of [
      randomBytes(8).toString('hex'), randomBytes(16).toString('hex'), randomBytes(32).toString('hex'),
      randomBytes(12).toString('base64'), randomBytes(32).toString('base64url'), randomUUID(),
    ]) assert.equal(isGuessable(secret), false, secret);
  }
  for (const secret of ['acme-secret-9f8a7b6c5d', 'correct horse battery staple']) {
    assert.equal(isGuessable(secret), false, secret);
  }
});

test('the documented command is never refused', () => {
  // `openssl rand -hex 32`, and its shortest sensible form.
  for (let round = 0; round < 100_000; round += 1) {
    for (const bytes of [32, 8]) {
      const secret = randomBytes(bytes).toString('hex');
      assert.equal(isGuessable(secret), false, secret);
    }
  }
});

test('sequences and patterns are refused', () => {
  for (const secret of [
    'abcdefghijklmnopqrstuvwxyz', 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789', 'zyxwvutsrqponmlkjihgfedcba', '0123456789abcdef',
    'asdfghjklzxcvbnm', 'qwertyuiopasdfghjkl', '1qaz2wsx3edc4rfv', 'abcd1234abcd1234efgh5678', 'mysite1-mysite1-mysite1',
    'deservefirst-deservefirst.com',
  ]) assert.equal(isGuessable(secret), true, secret);
});

test('short, repeated and placeholder ones are refused', () => {
  for (const secret of [
    'abc', 'secret', 'Tr0ub4dor&3', 'a'.repeat(64), 'abc'.repeat(20), 'abcdefgh'.repeat(4), '0101010101010101',
    'change-me-to-a-secret-key', 'your-secret-key-here', 'supersecretpassword', 'please_change_this_secret', '1234567890123456',
  ]) assert.equal(isGuessable(secret), true, secret);
});
