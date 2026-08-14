/**
 * Orders · tests/request-verdicts.test.mjs
 * The two predicates that answered in English, and the three cases they hide
 * (**B60-004**).
 *
 * `assertTransitionAllowed` has carried a key since Batch 28. `canAccept` and
 * `canSendQuote` did not: they returned `{ ok: false, reason: 'Only a quoted
 * request can be accepted.' }`, the service raised that sentence as the
 * `detail` with **no key at all**, and a French merchant read English from a
 * 422 no catalogue could reach. Dated migrate-on-touch as B60-004 since Batch
 * 60; this batch opened the file, so §9.24 says close it.
 *
 * What is pinned here is that each of the three real cases is now its own
 * answer, because they are three different things for a merchant to do next:
 *
 *   · the request is not quoted        → look at a different request;
 *   · the quote has run out            → send a new one;
 *   · the lines are not priced yet     → type the prices.
 *
 * The third was the lie worth removing. Both of `canSendQuote`'s failures
 * raised `request.status.cannotSendQuote` with `{status}`, so a SUBMITTED
 * request with unpriced lines was told "a submitted request cannot be quoted" —
 * which contradicts itself, since submitted is exactly the status a quote is
 * sent from.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  canAccept,
  canSendQuote,
  verdictDetail,
  REQUEST_STATUS,
} from '../../../../dist/modules/orders/domain/index.js';
import { EN } from '../../../../../../packages/ui/dist/i18n/en.js';
import { FR } from '../../../../../../packages/ui/dist/i18n/fr.js';
import { createTranslator } from '../../../../../../packages/ui/dist/i18n/translate.js';

const NOW = new Date('2026-08-14T12:00:00Z');

const money = (amountMinor) => ({ amountMinor: BigInt(amountMinor), currency: 'USD' });

const line = (id, quoted) => ({
  id,
  productId: `prd_${id}`,
  title: `Line ${id}`,
  quantity: 1,
  listPrice: money(1000),
  quotedPrice: quoted ? money(900) : null,
});

const request = (overrides = {}) => ({
  id: 'req_1',
  reference: 'RQ1001',
  status: REQUEST_STATUS.quoted,
  currency: 'USD',
  lines: [line('a', true)],
  quoteExpiresAt: new Date('2026-08-20T00:00:00Z'),
  version: 1,
  ...overrides,
});

// --- accepting ---------------------------------------------------------------

test('a quoted, unexpired request can be accepted', () => {
  assert.deepEqual(canAccept(request(), NOW), { ok: true });
});

test('a DRAFT request refuses with a key and the status as a code', () => {
  /**
   * The headline of B60-004. This was `{ ok: false, reason: 'Only a quoted
   * request can be accepted.' }` — a sentence, so the 422 carried no `reason`
   * at all and the screen printed English.
   */
  const verdict = canAccept(request({ status: REQUEST_STATUS.draft }), NOW);

  assert.equal(verdict.ok, false);
  assert.equal(verdict.reason, 'request.status.notQuoted');
  assert.deepEqual(verdict.params, { status: 'draft' });
});

test('the status travels as a CODE, never as an English word', () => {
  /**
   * **B58-005**'s rule, one module over: a parameter that carries
   * platform-written English produces a half-French sentence, which reads
   * worse than one that was never translated. `draft` is a vocabulary entry
   * with its own catalogue key, so the screen localises it before
   * interpolating.
   */
  const verdict = canAccept(request({ status: REQUEST_STATUS.submitted }), NOW);

  assert.equal(verdict.params.status, 'submitted');
  assert.ok(
    !/[A-Z ]/.test(String(verdict.params.status)),
    'a code, not a label — no capitals and no spaces',
  );
});

test('an EXPIRED quote gets its own key, not the not-quoted one', () => {
  /**
   * Proof #2 of the brief, and the case the old order of checks made
   * unreachable. `get()` lazily flips a lapsed quote to `expired` BEFORE
   * anything reads it, so by the time this ran the status was no longer
   * `quoted` and the first branch answered — the merchant whose quote ran out
   * was told "only a quoted request can be accepted", which is true, useless,
   * and hides the one fact that tells them what to do.
   */
  const lapsed = canAccept(request({ status: REQUEST_STATUS.expired }), NOW);

  assert.equal(lapsed.reason, 'request.quote.expired');
  assert.deepEqual(lapsed.params, {});
});

test('a quote whose validity has passed but which nothing has read yet is also expired', () => {
  /**
   * The other spelling of the same fact. A request still stored as `quoted`
   * whose `quoteExpiresAt` is in the past must not be acceptable — that is the
   * stale-price rule `isQuoteExpired` exists for, and it must not depend on
   * whether a lazy read happened first.
   */
  const stale = canAccept(
    request({ quoteExpiresAt: new Date('2026-08-01T00:00:00Z') }),
    NOW,
  );

  assert.equal(stale.reason, 'request.quote.expired');
});

// --- sending a quote ---------------------------------------------------------

test('a submitted request with every line priced can be quoted', () => {
  const ready = request({ status: REQUEST_STATUS.submitted, lines: [line('a', true), line('b', true)] });
  assert.deepEqual(canSendQuote(ready), { ok: true });
});

test('the WRONG STATUS and UNPRICED LINES are different refusals', () => {
  /**
   * They were one key until this batch, and the shared key was wrong for the
   * second case in a way a merchant could act on: it named the status as the
   * problem when the status was fine.
   */
  const wrongStatus = canSendQuote(request({ status: REQUEST_STATUS.draft }));
  assert.equal(wrongStatus.reason, 'request.status.cannotSendQuote');
  assert.deepEqual(wrongStatus.params, { status: 'draft' });

  const unpriced = canSendQuote(
    request({ status: REQUEST_STATUS.submitted, lines: [line('a', true), line('b', false), line('c', false)] }),
  );
  assert.equal(unpriced.reason, 'request.lines.notAllPriced');
  assert.deepEqual(unpriced.params, { unpriced: 2 }, 'and it counts them');
});

test('a submitted request with NO lines cannot be quoted either', () => {
  /**
   * `isFullyQuoted` is false for an empty list, deliberately: an empty quote is
   * a price list for nothing. It reports as unpriced lines rather than as a
   * status problem, and the count is honest at zero.
   */
  const empty = canSendQuote(request({ status: REQUEST_STATUS.submitted, lines: [] }));

  assert.equal(empty.reason, 'request.lines.notAllPriced');
  assert.deepEqual(empty.params, { unpriced: 0 });
});

// --- what a merchant actually reads ------------------------------------------

test('every verdict this module can raise renders in BOTH languages', () => {
  /**
   * The existing vocabulary test sweeps the domain for codes and checks the
   * ENGLISH catalogue. A refusal that renders in English and falls back to
   * English in French is exactly the state B60-004 described, so this one
   * checks both — and checks the French entry is not simply the English one
   * copied across.
   */
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  const cases = [
    ['request.status.notQuoted', { status: 'draft' }],
    ['request.quote.expired', {}],
    ['request.lines.notAllPriced', { unpriced: 2 }],
    ['request.status.cannotSendQuote', { status: 'submitted' }],
  ];

  for (const [key, params] of cases) {
    assert.notEqual(en(key, params), key, `${key} has no English entry`);
    assert.notEqual(fr(key, params), key, `${key} has no French entry`);
    assert.notEqual(fr(key, params), en(key, params), `${key} is not translated, only copied`);
  }
});

test('a rendered refusal interpolates its values', () => {
  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');

  assert.match(en('request.lines.notAllPriced', { unpriced: 3 }), /^3 line/);
  assert.match(fr('request.lines.notAllPriced', { unpriced: 3 }), /^3 ligne/);
  // The screen localises the code first, so the French sentence carries the
  // French word — never `draft` inside a French sentence (**B58-005**).
  assert.match(
    fr('request.status.notQuoted', { status: fr('request.status.draft') }),
    /brouillon/,
  );
});

test('the English detail is derived from the key, so the two cannot drift', () => {
  /**
   * The log's sentence lives next to the key it belongs to. What the merchant
   * reads still comes from the catalogue — this is for a developer reading a
   * log line, and for a client with no catalogue at all.
   */
  assert.equal(
    verdictDetail({ reason: 'request.quote.expired', params: {} }),
    'the quote has expired',
  );
  assert.match(
    verdictDetail({ reason: 'request.status.notQuoted', params: { status: 'draft' } }),
    /draft/,
  );
  assert.match(
    verdictDetail({ reason: 'request.lines.notAllPriced', params: { unpriced: 2 } }),
    /^2 line/,
  );
});
