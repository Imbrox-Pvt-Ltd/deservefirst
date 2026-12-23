/**
 * apps/api · tests/bounded-input.test.mjs
 * What a stranger or a merchant can send, and how long it may hold everybody.
 *
 * Each input is as large as its route accepts and built to be slow. All of
 * them once took from ten seconds to longer than anybody waited, on the one
 * thread that answers every store. The limit here is generous: a step that
 * grows with the square of its input misses it by far.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { monitorEventLoopDelay } from 'node:perf_hooks';

import {
  isValidEmail, parseFilterQuery, publicName, sanitiseRichText, stripTags,
} from '../../../packages/contracts/dist/index.js';
import { matchesPattern, parseCsv } from '../dist/core/entity-toolkit/index.js';
import { cleanSvg, cleanSvgInTurns } from '../dist/modules/files/domain/index.js';
import { publishMoment } from '../dist/modules/content/domain/index.js';
import { asksForPassword, plainText, versionRefFor } from '../dist/storefront/domain/index.js';
import { versionRefInTurns } from '../dist/storefront/application/version-ref.js';

const quick = (name, work, limit = 1_500) =>
  test(name, () => {
    const started = performance.now();
    work();
    const took = performance.now() - started;
    assert.ok(took < limit, `took ${Math.round(took)} ms`);
  });

quick('an address of 120,000 dots, which any visitor may type', () => {
  assert.equal(isValidEmail(`a@${'.'.repeat(120_000)}@`), false);
  assert.equal(isValidEmail('ada@example.com'), true);
  assert.equal(isValidEmail(`${'a'.repeat(242)}@example.com`), true);
});

quick('a name of 120,000 letters, which any visitor may sign a comment with', () => {
  const long = 'x'.repeat(120_000);
  assert.equal(publicName(long), long);
  assert.equal(publicName(`${long}@${long}.com`), null);
  assert.equal(publicName(`x@${'y'.repeat(120_000)}`) === null, false);
  assert.equal(publicName('Ann (ann@example.com)'), null);
});

quick('a megabyte of tags never closed, then closers that close nothing', () => {
  assert.match(sanitiseRichText('<p>'.repeat(170_000) + '</b>'.repeat(130_000)).html, /^<p>.*<\/p>$/);
  assert.equal(sanitiseRichText('<p><b>x</p>y</b>').html, '<p><b>x</b></p>y');
});

quick('thousands of attributes on one tag', () => {
  const tag = `<p ${'title=a '.repeat(65_000)}${'style="color:red" '.repeat(29_000)}>`;
  sanitiseRichText(tag, 'staffContent');
});

quick('a megabyte of "<" where a description is expected', () => {
  assert.equal(plainText('<'.repeat(1e6)).length, 1e6);
  assert.equal(plainText('<p '.repeat(3e5)).length, 9e5 - 1);
  assert.equal(stripTags('a<b>c</b> < d', ' '), 'a c  < d');
});

quick('eight megabytes of "<input" from a theme’s password page', () => {
  assert.equal(asksForPassword('<input '.repeat(1.1e6)), false);
  assert.equal(asksForPassword('<p><input type="password" name="password"></p>'), true);
});

quick('a search of one very long word', () => {
  assert.deepEqual(parseFilterQuery('a'.repeat(15_000)).filters, []);
  assert.deepEqual(
    parseFilterQuery('status:active vendor.name:"A B" rest').filters.map(({ field, value }) => [field, value]),
    [['status', 'active'], ['vendor.name', 'A B']],
  );
});

quick('a CSV header of 20,000 columns over 400,000 empty rows', () => {
  assert.throws(() => parseCsv(`${'a,'.repeat(20_000)}\n${'x\n'.repeat(4e5)}`), { status: 422 });
  assert.equal(parseCsv(`a,b\n${'1,2\n'.repeat(1e5)}`).rows.length, 1e5);
});

quick('a field pattern that would take hours', () => {
  assert.equal(matchesPattern('^(a+)+$', `${'a'.repeat(40)}!`), false);
  assert.equal(matchesPattern('^[A-Z]{3}$', 'ABC'), true);
  assert.equal(matchesPattern('^[A-Z]{3}$', 'ABCD'), false);
});

quick('a publish date of a megabyte', () => {
  assert.throws(() => publishMoment(`${' 00:00'.repeat(1.6e5)}x`, 'UTC'));
});

test('a drawing of twenty megabytes lets others in', async () => {
  const source = `<svg>${'<g a="1"/>'.repeat(9e5)}${'&amp;x'.repeat(1.5e6)}</svg>`;
  const delay = monitorEventLoopDelay({ resolution: 5 });
  delay.enable();
  const clean = await cleanSvgInTurns(source);
  delay.disable();
  assert.ok(delay.max / 1e6 < 400, `held for ${Math.round(delay.max / 1e6)} ms`);
  assert.ok(clean.body.equals(cleanSvg(source).body));
});

test('a theme’s reference is the one it always had', async () => {
  // Written down from before the hash was made faster: a different answer
  // would store every published theme a second time.
  const files = [{ path: 'assets/f0.css', contents: 'a'.repeat(1 << 20) }];
  assert.equal(versionRefFor(files), 'v_3b821e3314f07716');
  assert.equal(await versionRefInTurns(files), 'v_3b821e3314f07716');

  const mixed = [
    { path: 'b.png', contents: Buffer.from([0, 255, 128]) },
    { path: 'a.liquid', contents: 'réel \u{1f600}' },
  ];
  assert.equal(await versionRefInTurns(mixed), versionRefFor([...mixed].reverse()));
});
