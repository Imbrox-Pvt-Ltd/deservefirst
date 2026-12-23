/**
 * Web · tests/dev-mailbox.test.mjs
 * The mailbox page never fetches the mail itself.
 *
 * This server always looks local to the API, and the framework keeps an
 * `x-forwarded-for` the caller wrote, so nothing here can tell who is asking.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('the browser asks for captured email, never this server', () => {
  const page = read('../app/dev/mail/page.tsx');
  assert.doesNotMatch(page, /\bfetch\(|next\/headers|apiFetch/);
  assert.match(read('../components/DevMailbox.tsx'), /^'use client';[\s\S]*fetch\(source/);
});
