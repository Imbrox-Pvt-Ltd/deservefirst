/**
 * Catalogs · tests/catalog-rules.test.mjs
 * What a catalog may be called, what handle it gets, and which state changes
 * the product allows.
 *
 * The state machine is the part worth pinning. "Publish" quietly doing nothing
 * to an archived catalog is the failure §4.7 calls rejectable — the screen says
 * it worked and the offer never reaches anybody — so every refusal here is a
 * domain error rather than a silent success.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MAX_NAME_LENGTH,
  allowedTransitions,
  assertCatalogValid,
  assertTransitionAllowed,
  handleFrom,
  uniqueHandle,
} from '../../../../dist/modules/catalogs/domain/index.js';

test('a name becomes a URL-safe handle', () => {
  assert.equal(handleFrom('Spring 2026 Wholesale'), 'spring-2026-wholesale');
  assert.equal(handleFrom('  Ünïcode  &  Symbols!  '), 'unicode-symbols');
});

test('a name with nothing usable in it still gets a handle', () => {
  // `????` reducing to an empty string would produce a URL ending in a slash.
  assert.equal(handleFrom('???'), 'catalog');
  assert.equal(handleFrom(''), 'catalog');
});

test('two catalogs of the same name each get their own handle', () => {
  /**
   * Not an error to refuse: an agency runs one "Spring 2026" per client, and
   * telling somebody to rename a thing they named correctly is the wrong answer.
   */
  assert.equal(uniqueHandle('Spring 2026', []), 'spring-2026');
  assert.equal(uniqueHandle('Spring 2026', ['spring-2026']), 'spring-2026-2');
  assert.equal(uniqueHandle('Spring 2026', ['spring-2026', 'spring-2026-2']), 'spring-2026-3');
});

test('a catalog needs a name, and not an unbounded one', () => {
  assert.throws(() => assertCatalogValid({ name: '   ' }), /needs a name/);
  assert.throws(() => assertCatalogValid({ name: 'x'.repeat(MAX_NAME_LENGTH + 1) }), /at most/);
  assert.doesNotThrow(() => assertCatalogValid({ name: 'x'.repeat(MAX_NAME_LENGTH) }));
});

test('a description is bounded too', () => {
  assert.throws(() => assertCatalogValid({ name: 'Fine', description: 'x'.repeat(501) }), /at most/);
});

test('the state machine allows exactly what the product allows', () => {
  assert.doesNotThrow(() => assertTransitionAllowed('draft', 'published'));
  assert.doesNotThrow(() => assertTransitionAllowed('draft', 'archived'));
  assert.doesNotThrow(() => assertTransitionAllowed('published', 'draft'));
  assert.doesNotThrow(() => assertTransitionAllowed('published', 'archived'));
  assert.doesNotThrow(() => assertTransitionAllowed('archived', 'draft'));
});

test('an archived catalog cannot go straight back to being offered', () => {
  /**
   * It comes back as a draft so somebody looks at it before merchants see it
   * again — a catalog is usually archived because something in it was wrong.
   */
  assert.throws(() => assertTransitionAllowed('archived', 'published'), /cannot become/);
});

test('a transition to the state it is already in is refused, not ignored', () => {
  // Silently succeeding would tell a partner they published something twice
  // and leave them unsure which time counted.
  assert.throws(() => assertTransitionAllowed('published', 'published'), /already published/);
  assert.throws(() => assertTransitionAllowed('draft', 'draft'), /already draft/);
});

test('the screen and the domain agree on what can be offered', () => {
  /**
   * The detail screen draws a button per allowed transition, reading its own
   * copy of this table. Two copies of one rule is a real cost; this is where it
   * is paid, so a change here fails loudly rather than leaving a button that
   * the server refuses.
   */
  assert.deepEqual([...allowedTransitions('draft')], ['published', 'archived']);
  assert.deepEqual([...allowedTransitions('published')], ['draft', 'archived']);
  assert.deepEqual([...allowedTransitions('archived')], ['draft']);
});
