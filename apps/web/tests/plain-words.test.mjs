/**
 * Web · tests/plain-words.test.mjs
 * A refusal without a reason is still said in words, in English and French, and
 * French has its space before a colon.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { source } from './mount.mjs';

const { apiFetch, refusal } = source('lib/api.ts');
const ROOT = new URL('../../../', import.meta.url);

/** What a proxy, or an API that is only just there, answers. */
const EMPTY = [{ data: null, errors: [], meta: {} }, { message: 'Service Unavailable' }, null];

for (const [method, status, reason, unanswered] of [
  ['GET', 503, 'error.unreachable', true],
  ['GET', 429, 'error.unreachable', true],
  ['GET', 403, 'error.unknown', undefined],
  // Turned away before it was read; a broken-off one may have been done.
  ['POST', 429, 'error.unreachable', true],
  ['POST', 502, 'error.notKnown', true],
]) {
  test(`${method} refused with ${status} and no reason is said in words`, async (t) => {
    const logged = t.mock.method(console, 'error', () => {});
    for (const body of EMPTY) {
      globalThis.fetch = async () => Response.json(body, { status });
      const error = await apiFetch('/auth/session', { method }).then(() => assert.fail('was not refused'), (thrown) => thrown);
      assert.equal(error.status, status);
      assert.doesNotMatch(error.message, /Request to|\/auth\/session|failed with|undefined/);
      assert.deepEqual([refusal(error).message, refusal(error).unanswered], [reason, unanswered]);
      assert.ok(EN[reason] && FR[reason] && EN[reason] !== FR[reason]);
    }
    assert.ok(logged.mock.calls.some(({ arguments: [line] }) => line.includes('/auth/session') && line.includes(status)), 'the log has the rest');
  });
}

test('a name and what it is about are joined by the catalogue, not in English', () => {
  assert.equal(FR['kit.colon'], '\u00a0:');
  assert.equal(FR['kit.about'], '{name}\u00a0: {value}');
  const files = globSync(['apps/web/{app,components}/**/*.tsx', 'packages/ui/src/kit/**/*.tsx'], { cwd: ROOT.pathname })
    .filter((file) => !file.includes('.next'));
  assert.ok(files.length > 200);
  const glued = files.filter((file) => /\bt\([^`\n]*\)\}: ?(\$\{|$)|\}: \$\{(t|say)\(/m.test(readFileSync(new URL(file, ROOT), 'utf8')));
  assert.deepEqual(glued, []);
});
