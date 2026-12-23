/**
 * Web · tests/unreachable.test.mjs
 * What a person reads when the API gives no answer, and which pages may send
 * them to sign in.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { UnreachableError, answerOf, browserLocale } from '../lib/unreachable.ts';
import { readSession } from '../lib/stores.ts';

const quiet = (t) => t.mock.method(console, 'error', () => {});
const say = async () => 'Le serveur n’a pas répondu.';

test('the browser chooses the language, among the ones there are', () => {
  assert.equal(browserLocale('fr-CA,fr;q=0.9,en;q=0.8'), 'fr');
  assert.equal(browserLocale('de-DE,FR;q=0.7'), 'fr');
  assert.equal(browserLocale('en-GB,fr;q=0.5'), 'en');
  for (const nothing of [null, '', 'de', '*', '<script>']) assert.equal(browserLocale(nothing), 'en');
});

test('the runtime’s words go to the log and never to the reader', async (t) => {
  const log = quiet(t);
  const refused = answerOf(async () => { throw new TypeError('fetch failed'); }, say);
  await assert.rejects(refused, (error) => {
    assert.ok(error instanceof UnreachableError);
    assert.equal(error.message, 'Le serveur n’a pas répondu.');
    assert.equal(error.reason, 'error.unreachable');
    return true;
  });
  assert.equal(log.mock.callCount(), 1);
});

test('a page from something in between is no answer, and a 401 stays one', async (t) => {
  quiet(t);
  const html = (status) => answerOf(async () => new Response('<html>', { status }), say);
  assert.equal((await readSession(() => html(502))).kind, 'failed');
  assert.equal((await readSession(() => html(401))).kind, 'signedOut');
});

test('an answer is handed on with its body', async () => {
  const { response, body } = await answerOf(async () => Response.json({ data: 1 }, { status: 201 }), say);
  assert.deepEqual([response.status, body], [201, { data: 1 }]);
});

test('no page sends a person to sign in because the session came back empty', () => {
  const app = new URL('../app', import.meta.url).pathname;
  const pages = readdirSync(app, { recursive: true }).filter((file) => /\.tsx?$/.test(file));
  const wrong = pages.filter((file) => {
    const source = readFileSync(join(app, file), 'utf8');
    return /signInUrl/.test(source) && /await currentSession\(\)/.test(source);
  });
  assert.deepEqual(wrong, [], 'read it with readSession, which tells "no" from "no answer"');
});
