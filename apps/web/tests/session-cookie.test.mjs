/**
 * Web · tests/session-cookie.test.mjs
 * In production no other host can set the admin's session cookie.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

const nameIn = async (env) => {
  process.env.NODE_ENV = env;
  return (await import(`../lib/auth-entry.ts?${env}`)).SESSION_COOKIE;
};

test('the session cookie belongs to one host, except on a developer’s machine', async () => {
  assert.equal(await nameIn('production'), '__Host-df_session');
  assert.equal(await nameIn('development'), 'df_session');
});
