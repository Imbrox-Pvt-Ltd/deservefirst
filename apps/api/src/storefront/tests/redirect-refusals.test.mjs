/**
 * Storefront · tests/redirect-refusals.test.mjs
 * Why a MERCHANT's redirect was refused, in the merchant's language
 * (**B74-002**).
 *
 * Batch 74 refused a redirect on purpose, to raise an untitled Banner and prove
 * its tone word had become a key. It had — the banner announced **Erreur :**
 * and its × said **Fermer** — and inside that French chrome sat
 *
 *     "/not-a-path" → "also-not-a-path": a redirect may only point at a path
 *     on this store, starting with "/"
 *
 * which is the sentence the platform writes for its own LOG, delivered to a
 * merchant because it was the only thing on the wire. `reason` was `null`.
 *
 * Four things are pinned here, and the last two are the ones that would
 * otherwise make the batch cosmetic:
 *
 *   1. every refusal answers with a KEY plus values, and the values are paths
 *      and numbers rather than prose;
 *   2. every key the unions DECLARE renders in en and fr, and the French is a
 *      translation rather than the English copied across;
 *   3. **the transport forwards it** — a controller that drops `reason` leaves
 *      the screen exactly as English as it was (**B69-003**);
 *   4. **the screen renders it** — §9.24 is not satisfied by a key nobody
 *      looks up.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  assertRedirectValid,
  RedirectError,
  refusalDetail,
} from '../../../dist/storefront/domain/redirects.js';
import { missingTargetReason, redirectTargetOf } from '../../../dist/storefront/domain/stale-redirects.js';
import { RedirectRefused, RedirectService } from '../../../dist/storefront/application/redirect-service.js';
import { EN } from '../../../../../packages/ui/dist/i18n/en.js';
import { FR } from '../../../../../packages/ui/dist/i18n/fr.js';
import { createTranslator } from '../../../../../packages/ui/dist/i18n/translate.js';

const source = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');

/**
 * One file's CODE, with its comments removed.
 *
 * The same lesson Batch 74 wrote into the design system's sweep (**B74-004**),
 * and it bit again here within the hour: the comment in `redirect-service.ts`
 * explaining the defect quotes the old line — `new RedirectRefused('invalid',
 * error.message)` — and the source scan below duly found it. A rule that goes
 * red on the prose explaining it gets satisfied by deleting the prose.
 *
 * Kept local rather than shared: `packages/ui` and `apps/api` have no common
 * test library, and inventing one to hold twenty lines would be the bigger
 * change. Strings survive untouched — this is not an escape hatch, and a
 * literal moved into a comment does not run.
 */
function code(text) {
  let out = '';
  let mode = 'code';

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    const next = text[i + 1];

    if (mode === 'code') {
      if (char === '/' && next === '/' && text[i - 1] !== ':') { mode = 'line'; i += 1; continue; }
      if (char === '/' && next === '*') { mode = 'block'; i += 1; continue; }
      if (char === "'" || char === '"' || char === '`') mode = char;
      out += char;
      continue;
    }

    if (mode === 'line') { if (char === '\n') { mode = 'code'; out += char; } continue; }
    if (mode === 'block') { if (char === '*' && next === '/') { mode = 'code'; i += 1; } continue; }

    out += char;
    if (char === '\\') { out += next ?? ''; i += 1; continue; }
    if (char === mode) mode = 'code';
  }

  return out;
}

/** A repository that accepts writes and remembers which sources are taken. */
function repository(existing = []) {
  const rows = [...existing];
  return {
    rows,
    list: async () => rows,
    findByPath: async (path) => rows.find((row) => row.from === path) ?? null,
    create: async (from, to, bySystem) => {
      const row = { id: `r${rows.length + 1}`, from, to, bySystem };
      rows.push(row);
      return row;
    },
    remove: async (id) => {
      const index = rows.findIndex((row) => row.id === id);
      if (index === -1) return false;
      rows.splice(index, 1);
      return true;
    },
  };
}

/** Runs something that should refuse, and hands back the refusal. */
async function refusalOf(run) {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof RedirectRefused, `expected a RedirectRefused, got ${error}`);
    return error;
  }
  assert.fail('expected a refusal, got none');
}

// --- every branch a merchant can hit -----------------------------------------

test('every refusal answers with a catalogue key, its values and a pointer', async () => {
  /**
   * The whole surface in one table, deliberately. The defect this closes was
   * not one bad message: it was seven of them, written one at a time at seven
   * throw sites, each perfectly reasonable in English.
   */
  const cases = [
    [{ from: '/', to: '/collections/all' }, 'redirect.rule.homePage', {}, 'from'],
    [{ from: '', to: '/collections/all' }, 'redirect.rule.homePage', {}, 'from'],
    [
      { from: '/old', to: 'https://shop.test@evil.test/x' },
      'redirect.rule.targetOffSite',
      { to: 'https://shop.test@evil.test/x' },
      'to',
    ],
    [
      { from: '/old', to: '//evil.test/x' },
      'redirect.rule.targetOffSite',
      { to: '//evil.test/x' },
      'to',
    ],
    [{ from: '/loop', to: '/loop' }, 'redirect.rule.selfLoop', { from: '/loop' }, 'from'],
  ];

  for (const [input, reason, params, pointer] of cases) {
    const service = new RedirectService(repository());
    const error = await refusalOf(() => service.create(input));

    assert.equal(error.reason, reason, `${input.from} → ${input.to}`);
    assert.deepEqual(error.params, params);
    assert.equal(error.pointer, pointer, `${reason} should mark ${pointer}`);
    assert.equal(error.code, 'invalid');
  }
});

test('a source that is already redirected names both paths, because both are the merchant’s', async () => {
  const service = new RedirectService(repository([{ id: 'r0', from: '/taken', to: '/a' }]));
  const error = await refusalOf(() => service.create({ from: '/taken', to: '/b' }));

  assert.equal(error.reason, 'redirect.rule.sourceTaken');
  assert.equal(error.code, 'taken');
  // Both values are strings the merchant typed — one now, one earlier
  // (**B58-005**). Neither is a phrase this platform wrote.
  assert.deepEqual(error.params, { from: '/taken', to: '/a' });
});

test('a redirect that is not there refuses with a key rather than a shrug', async () => {
  const service = new RedirectService(repository());
  const error = await refusalOf(() => service.remove('r-nope'));

  assert.equal(error.reason, 'redirect.rule.notFound');
  assert.equal(error.code, 'not_found');
});

test('the import refuses a file the same way it refuses a form', async () => {
  const service = new RedirectService(repository());

  const noRows = await refusalOf(() => service.importCsv('from,to'));
  assert.equal(noRows.reason, 'redirect.import.noRows');
  assert.equal(noRows.pointer, 'csv');

  const wrongFile = await refusalOf(() =>
    service.importCsv('email,signed up at\nsomebody@example.com,2026-01-01'),
  );
  assert.equal(wrongFile.reason, 'redirect.import.noPathColumn');
  // The merchant's own column names, joined by punctuation — not by a word.
  assert.deepEqual(wrongFile.params, { headers: 'email, signed up at' });
});

test('a reason is a key, and its shape is what tells a reviewer prose crept back', async () => {
  /**
   * The same guard the discounts module carries. A dotted, spaceless,
   * full-stopless string cannot be an English sentence by accident.
   */
  const service = new RedirectService(repository());
  const error = await refusalOf(() => service.create({ from: '/a', to: 'javascript:alert(1)' }));

  assert.match(error.reason, /^[a-z]+(\.[a-zA-Z]+)+$/, `${error.reason} looks like prose`);
  assert.ok(!error.reason.includes(' '));
});

test('a redirect that is fine is still fine', async () => {
  const service = new RedirectService(repository());
  const created = await service.create({ from: '/old-summer-sale', to: '/collections/sale' });

  assert.equal(created.from, '/old-summer-sale');
  assert.equal(created.to, '/collections/sale');
  assert.doesNotThrow(() => assertRedirectValid({ from: '/a', to: '/b' }));
});

// --- what the merchant actually reads ----------------------------------------

/** Every key a union declares, read off the source rather than retyped. */
function declared(file, pattern, prefix) {
  const union = pattern.exec(source(file));
  assert.ok(union, `${file} should declare that union`);
  return [...union[1].matchAll(new RegExp(`'(${prefix}\\.[a-zA-Z.]+)'`, 'g'))].map((m) => m[1]);
}

const refusalKeys = () =>
  declared('../domain/redirects.ts', /export type RedirectRefusal =([\s\S]*?);/, 'redirect');
const staleKeys = () =>
  declared('../domain/stale-redirects.ts', /export type StaleReason =([\s\S]*?);/, 'redirect');

test('every key in both unions renders in BOTH languages', () => {
  /**
   * Not "every key this test happens to throw" — every key the unions DECLARE.
   * A member added without a catalogue entry renders as
   * `redirect.rule.somethingNew` on a merchant's screen in every language, and
   * a test that only walked the branches it knows about would not see it.
   */
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  const values = { from: '/a', to: '/b', headers: 'email', count: 3, max: 2 };

  const keys = [...refusalKeys(), ...staleKeys()];
  assert.ok(keys.length >= 24, `expected both unions, found ${keys.length}`);

  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
    assert.notEqual(fr(key, values), en(key, values), `${key} is not translated, only copied`);
  }
});

test('a rendered refusal interpolates the merchant’s own words in both languages', () => {
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  assert.match(fr('redirect.rule.sourceTaken', { from: '/taken', to: '/a' }), /^\/taken redirige/);
  assert.match(en('redirect.rule.sourceTaken', { from: '/taken', to: '/a' }), /^\/taken already/);
  assert.match(fr('redirect.import.tooManyRows', { count: 3000, max: 2000 }), /3000.*2000/);
  assert.match(fr('redirect.import.noPathColumn', { headers: 'email, date' }), /email, date/);
  // A missing value stays visible rather than rendering `undefined` at a
  // merchant — the same rule every other catalogue keeps.
  assert.match(en('redirect.import.tooManyRows', {}), /\{count\}/);
});

test('a refusal carries no platform-written English in its values (B58-005)', () => {
  /**
   * The rule that stops this migration being undone one convenience at a time.
   * A `{param}` holding a sentence translates nothing — it moves the English
   * one level in, where no catalogue check can see it.
   *
   * Asserted against the DECLARED shape rather than against the values a test
   * happens to produce: the params interface is the contract, and every member
   * of it is a path the merchant typed, their own column names, or a number.
   */
  const declaredParams = /export interface RedirectRefusalParams \{([\s\S]*?)\n\}/.exec(
    source('../domain/redirects.ts'),
  );
  assert.ok(declaredParams, 'the params shape should be declared');

  const fields = [...declaredParams[1].matchAll(/readonly (\w+)\?:\s*(\w+)/g)].map((m) => [
    m[1],
    m[2],
  ]);
  assert.deepEqual(fields, [
    ['from', 'string'],
    ['to', 'string'],
    ['headers', 'string'],
    ['count', 'number'],
    ['max', 'number'],
  ]);
});

test('the operator sentence is not what the merchant reads', () => {
  /**
   * `refusalDetail` exists because an `Error` needs a `message`. It is
   * deliberately lower-case and fragmentary — it reads as a log line, not as
   * copy — so a screen printing it instead of `t(reason)` looks obviously
   * wrong rather than merely untranslated (**B58-005**).
   */
  const error = new RedirectError({ from: '/a', to: '/b' }, 'redirect.rule.selfLoop', {});

  assert.match(error.message, /"\/a" → "\/b"/, 'a log line names the rule');
  assert.ok(error.message.includes(refusalDetail('redirect.rule.selfLoop', {})));
  assert.ok(!refusalDetail('redirect.rule.selfLoop', {}).endsWith('.'), 'a fragment, not a sentence');

  // And what the merchant reads instead is a complete sentence in their own
  // language, which is the whole difference.
  assert.match(FR['redirect.rule.selfLoop'], /\.$/);
});

test('the stale report answers with keys too', () => {
  /**
   * A report rather than a refusal, and on the same screen — so a French
   * merchant would have read a French banner above an English column.
   */
  assert.equal(missingTargetReason({ kind: 'product', handle: 'x' }), 'redirect.stale.productMissing');
  assert.equal(
    missingTargetReason(redirectTargetOf('https://example.com/x')),
    'redirect.stale.otherSite',
  );
  assert.equal(missingTargetReason(redirectTargetOf('/cart')), 'redirect.stale.pathNotChecked');
});

// --- the call sites, not just the shape (B69-003) ----------------------------

test('no throw on this route still carries an English sentence', () => {
  /**
   * Every assertion above would pass with a single throw left un-migrated —
   * they only ask about the branches they name. This asks the SOURCE: every
   * refusal constructed anywhere on this route names a key.
   */
  for (const file of [
    '../application/redirect-service.ts',
    '../api/redirects.controller.ts',
    '../domain/redirects.ts',
  ]) {
    const text = code(source(file));
    for (const match of text.matchAll(/new RedirectRefused\(\s*'[a-z_]+',\s*([^,)]+)/g)) {
      const second = match[1].trim();
      assert.match(
        second,
        /^('redirect\.[a-zA-Z.]+'|error\.reason)$/,
        `${file} refuses with ${second} — a refusal must name a key, not a sentence`,
      );
    }
    for (const match of text.matchAll(/new RedirectError\(\s*[^,]+,\s*([^,)]+)/g)) {
      assert.match(
        match[1].trim(),
        /^'redirect\.[a-zA-Z.]+'$/,
        `${file} throws with ${match[1]} — the domain must name a key too`,
      );
    }
  }
});

test('the transport forwards the key and its values', () => {
  /**
   * The half that would have made this whole batch cosmetic, and the half that
   * WAS missing: `asHttp` rebuilt the error with `{ status, code }` and nothing
   * else, so every key added below it would have been dropped between the
   * service and the screen while every unit test passed.
   */
  const controller = code(source('../api/redirects.controller.ts'));
  const branch = /function asHttp[\s\S]*?\n\}/.exec(controller);

  assert.ok(branch, 'the controller needs its refusal-to-HTTP branch');
  assert.match(branch[0], /reason: error\.reason/, 'the branch must send the refusal key');
  assert.match(branch[0], /params: error\.params/, 'the branch must send its values');
});

test('the screen renders the key rather than the English detail', () => {
  /**
   * §9.24: a refusal migrated on the wire and printed as `detail` on the screen
   * is not migrated. This is the last call site, and the only one a merchant
   * can see.
   */
  const action = code(source('../../../../web/app/actions/redirects.ts'));
  const screen = code(source('../../../../web/components/RedirectList.tsx'));

  assert.match(action, /reason: error\.reason/, 'the action must forward the key');
  assert.match(action, /params: error\.params/, 'and its values');
  assert.match(screen, /t\(result\.reason/, 'the screen must render the key through t()');
  const window = code(source('../../../../web/components/RedirectImport.tsx'));
  assert.match(window, /t\(row\.reason/, 'and every refused row of an import');
  assert.match(screen, /t\(brokenById\.get/, 'and the stale column beside them');
  assert.doesNotMatch(
    screen,
    /setError\(result\.error \?\?/,
    'the screen must not fall back to the English detail before trying the key',
  );
});
