/**
 * API · tests/merchant-patterns.test.mjs
 * A pattern a merchant wrote: refused when it cannot be used, and never slow.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { PATTERN_LIMITS, patternProblem, patternTime, tryPattern, validateMetafieldValue } from '../dist/core/entity-toolkit/index.js';
import { RULES } from '../../../tools/fitness/src/index.mjs';

const LONGEST = 65_536;
const SLOW = ['^(a+)+$', '(a|a)*b', '(a|aa)+$', '([a-zA-Z]+)*$', '.*.*.*=.*', '(\\w+\\s?)*#', '^(([a-z])+.)+[A-Z]([a-z])+$', '(x+x+)+y', '(\\p{L}+[ .,!-]*)+#', '(.*a){20}', '((a?){50})(a{50})z'];

test('what the engine cannot do is refused by name', () => {
  for (const pattern of ['(?<=a)b', '(?<!a)b', '(?=a)b', '(?!a)b']) assert.equal(patternProblem(pattern), 'lookAround', pattern);
  for (const pattern of ['(a)\\1', '[', '(', 'a**', '\\']) assert.equal(patternProblem(pattern), 'unsupported', pattern);
  assert.equal(patternProblem('a'.repeat(PATTERN_LIMITS.length)), null);
  assert.equal(patternProblem('a'.repeat(PATTERN_LIMITS.length + 1)), 'tooLong');
  assert.equal(patternProblem('^[A-Z]{2}-\\d{4}$'), null);
});

test('a short pattern that is enormous is refused at once', () => {
  for (const pattern of ['(a{1000}){1000}', '((a{100}){100}){100}', '\\p{L}{1000}'.repeat(16), '(((a{9}){9}){9}){9}']) {
    const started = performance.now();
    assert.equal(patternProblem(pattern), 'tooLarge', pattern);
    assert.ok(performance.now() - started < 200, `${pattern} took ${performance.now() - started} ms`);
  }
});

test('all patterns of one save share one allowance, over the longest text', () => {
  const texts = [`${'a'.repeat(LONGEST - 1)}!`, 'lorem ipsum '.repeat(6000).slice(0, LONGEST), 'é日'.repeat(LONGEST / 2)];
  const time = patternTime();
  const started = performance.now();
  // As many tries as this machine needs to spend it, and a cap so that it cannot go on for ever.
  let spent = false;
  for (let at = 0; at < 5_000 && !spent; at += 1) {
    const [pattern, text] = [SLOW[at % SLOW.length], texts[Math.floor(at / SLOW.length) % texts.length]];
    spent = tryPattern(pattern, text, time) === 'tooSlow';
  }
  const took = performance.now() - started;
  assert.ok(spent, 'the allowance is never spent');
  assert.ok(took < PATTERN_LIMITS.time + 100, `one save held the API for ${Math.round(took)} ms`);
  // What nobody finished checking is never called a mismatch.
  assert.equal(tryPattern('a', 'a', time), 'tooSlow');
  assert.equal(tryPattern('a', 'a'), 'matches');
});

test('a list of 128 values is checked well inside the allowance', () => {
  const finishes = () => {
    const time = patternTime();
    return Array.from({ length: 128 }, () => tryPattern('^(a+)+$', `${'a'.repeat(500)}!`, time)).every((answer) => answer === 'differs');
  };
  // Half the allowance on a quiet machine. A test run is not one, so it may try again.
  assert.ok(finishes() || finishes() || finishes());
});

test('a pattern stopped half-way still answers rightly afterwards', () => {
  const pattern = '(.*a){20}z';
  assert.equal(tryPattern(pattern, `z${'a'.repeat(LONGEST)}`, { left: 1 }), 'tooSlow');
  assert.equal(tryPattern(pattern, `${'a'.repeat(20)}z`), 'matches');
  assert.equal(tryPattern(pattern, `${'a'.repeat(19)}z`), 'differs');
});

test('a product field says when its pattern was not finished or not supported', () => {
  const field = (regex) => ({ namespace: 'custom', key: 'code', type: 'single_line_text', validation: { regex } });
  assert.throws(() => validateMetafieldValue(field('^\\d+$'), 'x'), /does not match/);
  assert.throws(() => validateMetafieldValue(field('(?<=a)b'), 'ab'), /not one this platform supports/);
  assert.doesNotThrow(() => validateMetafieldValue(field('^\\d+$'), '12'));
});

test('only one file knows the library, and its look-behinds stay off', () => {
  const door = 'apps/api/src/core/entity-toolkit/bounded-pattern.ts';
  const rule = RULES.find(({ name }) => name === 'pattern-engine-one-door');
  const text = readFileSync(join(import.meta.dirname, '../../..', door), 'utf8');
  assert.deepEqual(rule.run([{ relativePath: door, text }]), []);
  assert.equal(rule.run([{ relativePath: door, text: text.replace('compile(pattern);', 'compile(pattern, RE2JS.LOOKBEHINDS);') }]).length, 1);
  assert.equal(rule.run([{ relativePath: 'apps/api/src/other.ts', text: "import { RE2JS } from 're2js';" }]).length, 1);
});
