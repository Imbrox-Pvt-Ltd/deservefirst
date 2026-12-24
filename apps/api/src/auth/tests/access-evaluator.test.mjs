/**
 * Auth · tests/access-evaluator.test.mjs
 * The precedence rules of the single access decision. Order matters here: these
 * tests exist so a later refactor cannot quietly let a store enable outrank a
 * plan denial, or a support session outrank its own permission list.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { AccessDeniedError, AccessEvaluator } from '../../../dist/auth/application/index.js';

const ports = (overrides = {}) => ({
  isModuleEnabledGlobally: async () => true,
  isModuleEnabledForStore: async () => true,
  isStoreSuspended: async () => false,
  isEntitled: async () => true,
  permissionRequiresApproval: () => false,
  supportSessionValid: async () => true,
  ...overrides,
});

const context = (overrides = {}) => ({
  requestId: 'r', correlationId: 'c', actorType: 'user', userId: 'u1',
  organizationId: 'o1', businessEntityId: null, storeId: 's1', partnerId: null,
  accessType: 'member', roleKeys: [], permissions: ['catalog.read'],
  supportSessionId: null, entitlementsHash: null, locale: 'en-US',
  timeZone: 'UTC', shardKey: null,
  ...overrides,
});

test('a store-scoped action without a store context is refused', async () => {
  const evaluator = new AccessEvaluator(ports());
  const decision = await evaluator.evaluate({
    context: context({ storeId: null }),
    permission: 'catalog.read',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'no-store-context');
});

test('organization membership alone does not grant store data access', async () => {
  const evaluator = new AccessEvaluator(ports());
  // Org context present, store context absent — still refused.
  const decision = await evaluator.evaluate({
    context: context({ storeId: null, organizationId: 'o1', permissions: ['catalog.read'] }),
    permission: 'catalog.read',
  });
  assert.equal(decision.allowed, false);
});

test('a request scoped to one store cannot act on another', async () => {
  const evaluator = new AccessEvaluator(ports());
  const decision = await evaluator.evaluate({
    context: context(),
    permission: 'catalog.read',
    targetStoreId: 's2',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'store-mismatch');
});

test('a missing permission is refused, and wildcards are not honoured', async () => {
  const evaluator = new AccessEvaluator(ports());

  const missing = await evaluator.evaluate({ context: context(), permission: 'catalog.write' });
  assert.equal(missing.reason, 'permission-missing');

  // "*" is how a support role quietly becomes an admin role.
  const wildcard = await evaluator.evaluate({
    context: context({ permissions: ['*'] }),
    permission: 'catalog.write',
  });
  assert.equal(wildcard.allowed, false);
});

test('an expired support session is no session, not a reduced one', async () => {
  const evaluator = new AccessEvaluator(ports({ supportSessionValid: async () => false }));
  const decision = await evaluator.evaluate({
    context: context({ supportSessionId: 'sup-1', accessType: 'support' }),
    permission: 'catalog.read',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'support-session-expired');
});

test('support access is bounded by its own explicit permission list', async () => {
  const evaluator = new AccessEvaluator(ports());
  const decision = await evaluator.evaluate({
    context: context({ supportSessionId: 'sup-1', accessType: 'support', permissions: ['store.read'] }),
    permission: 'customers.pii.read',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'permission-missing');
});

test('a global module disable outranks a store enable', async () => {
  const evaluator = new AccessEvaluator(
    ports({ isModuleEnabledGlobally: async () => false, isModuleEnabledForStore: async () => true }),
  );
  const decision = await evaluator.evaluate({
    context: context(),
    permission: 'catalog.read',
    moduleId: 'catalog',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'module-disabled');
});

test('a plan denial outranks a store enable', async () => {
  const evaluator = new AccessEvaluator(
    ports({ isModuleEnabledForStore: async () => true, isEntitled: async () => false }),
  );
  const decision = await evaluator.evaluate({
    context: context(),
    permission: 'catalog.read',
    moduleId: 'catalog',
  });
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'not-entitled');
});

test('permission is checked before entitlement, so billing is never the excuse for authz', async () => {
  const evaluator = new AccessEvaluator(ports({ isEntitled: async () => false }));
  const decision = await evaluator.evaluate({
    context: context({ permissions: [] }),
    permission: 'catalog.read',
    moduleId: 'catalog',
  });
  // Both would fail; the answer must be the authorisation one.
  assert.equal(decision.reason, 'permission-missing');
});

test('a sensitive action is allowed but flagged for approval', async () => {
  const evaluator = new AccessEvaluator(ports({ permissionRequiresApproval: () => true }));
  const decision = await evaluator.evaluate({
    context: context({ permissions: ['orders.refund'] }),
    permission: 'orders.refund',
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.requiresApproval, true);
});

test('assert throws with the right status for each denial class', async () => {
  const denied = new AccessEvaluator(ports());
  await assert.rejects(
    () => denied.assert({ context: context({ permissions: [] }), permission: 'catalog.read' }),
    (error) => error instanceof AccessDeniedError && error.status === 403,
  );

  // Entitlement is a billing problem, and the client should be able to tell.
  const unentitled = new AccessEvaluator(ports({ isEntitled: async () => false }));
  await assert.rejects(
    () => unentitled.assert({ context: context(), permission: 'catalog.read', moduleId: 'catalog' }),
    (error) => error instanceof AccessDeniedError && error.status === 402,
  );
});

test('a fully authorised action passes', async () => {
  const evaluator = new AccessEvaluator(ports());
  const decision = await evaluator.assert({
    context: context(),
    permission: 'catalog.read',
    moduleId: 'catalog',
  });
  assert.equal(decision.allowed, true);
  assert.equal(decision.requiresApproval, false);
});

// --- what a refused person READS (B77-001) -----------------------------------

/**
 * Batch 77 keyed the failure page and left the refusal English underneath it:
 * a French merchant read « Impossible de charger les cartes-cadeaux. » above
 * `No assigned role grants "giftCards.read".`, and the envelope carried
 * `reason: null`, so no screen could have translated it.
 *
 * Four things are pinned here, and the last two are the ones that decide
 * whether any of it reaches a person:
 *
 *   1. every refusal answers with a KEY and identifier values;
 *   2. every key the union DECLARES is in en and fr, translated not copied;
 *   3. the transport forwards both (**B69-003**, learned three packs running);
 *   4. the screen renders them (§9.24).
 */

import { readFileSync } from 'node:fs';
import { denialDetail } from '../../../dist/auth/application/index.js';
import { EN } from '../../../../../packages/ui/dist/i18n/en.js';
import { FR } from '../../../../../packages/ui/dist/i18n/fr.js';
import { createTranslator } from '../../../../../packages/ui/dist/i18n/translate.js';

const source = (relative) => readFileSync(new URL(relative, import.meta.url), 'utf8');

test('every refusal answers with a catalogue key and identifier values', async () => {
  const cases = [
    [
      { context: context({ storeId: null }), permission: 'catalog.read' },
      'access.denied.noStoreContext',
      {},
    ],
    [
      { context: context(), permission: 'catalog.read', targetStoreId: 's2' },
      'access.denied.storeMismatch',
      { store: 's2', scope: 's1' },
    ],
    [
      { context: context({ permissions: [] }), permission: 'giftCards.read' },
      'access.denied.permissionMissing',
      { permission: 'giftCards.read' },
    ],
    [
      { context: context({ supportSessionId: 'sup_1', permissions: [] }), permission: 'orders.read' },
      'access.denied.supportPermissionMissing',
      { permission: 'orders.read' },
    ],
  ];

  for (const [request, key, params] of cases) {
    const decision = await new AccessEvaluator(ports()).evaluate(request);
    assert.equal(decision.allowed, false);
    assert.equal(decision.key, key);
    assert.deepEqual(decision.params, params);
  }

  // The module three, which need a moduleId to reach.
  const withModule = { context: context(), permission: 'catalog.read', moduleId: 'gift-cards' };
  for (const [port, key] of [
    ['isModuleEnabledGlobally', 'access.denied.moduleDisabledPlatform'],
    ['isModuleEnabledForStore', 'access.denied.moduleDisabledStore'],
    ['isEntitled', 'access.denied.notEntitled'],
  ]) {
    const decision = await new AccessEvaluator(ports({ [port]: async () => false })).evaluate(withModule);
    assert.equal(decision.key, key, `${port} should refuse with ${key}`);
    assert.deepEqual(decision.params, { module: 'gift-cards' });
  }
});

test('a permission travels as an identifier, never inside a sentence', () => {
  /**
   * **B58-005.** `giftCards.read` is a code — the same string this platform
   * uses in its own config, and exactly what a merchant quotes to whoever
   * administers their roles. Assembling `No assigned role grants` into the
   * param is the defect this batch removes, and the params shape is asserted
   * as the closed set of identifiers that makes it impossible.
   */
  const declared = /export interface AccessRefusalParams \{([\s\S]*?)\n\}/.exec(
    source('../application/access-evaluator.ts'),
  );
  assert.ok(declared, 'the params shape should be declared');
  assert.deepEqual(
    [...declared[1].matchAll(/readonly (\w+)\?: (\w+)/g)].map((m) => [m[1], m[2]]),
    [['permission', 'string'], ['module', 'string'], ['store', 'string'], ['scope', 'string']],
  );
});

test('every key in the union renders in BOTH languages', () => {
  const union = /export type AccessRefusal =([\s\S]*?);/.exec(
    source('../application/access-evaluator.ts'),
  );
  assert.ok(union, 'the refusal union should be declared');
  const keys = [...union[1].matchAll(/'(access\.denied\.[a-zA-Z]+)'/g)].map((m) => m[1]);
  assert.ok(keys.length >= 8, `expected the whole union, found ${keys.length}`);

  const en = createTranslator({ en: EN }, 'en');
  const fr = createTranslator({ en: EN, fr: FR }, 'fr-CA');
  const values = { permission: 'giftCards.read', module: 'gift-cards', store: 's2', scope: 's1' };

  for (const key of keys) {
    assert.ok(Object.hasOwn(EN, key), `${key} has no English entry`);
    assert.ok(Object.hasOwn(FR, key), `${key} has no French entry`);
    assert.notEqual(fr(key, values), en(key, values), `${key} is not translated, only copied`);
  }

  // The identifier is interpolated, not translated, in either language.
  assert.match(en('access.denied.permissionMissing', values), /giftCards\.read/);
  assert.match(fr('access.denied.permissionMissing', values), /giftCards\.read/);
});

test('the operator sentence is not what the merchant reads', () => {
  /**
   * `denialDetail` exists because an `Error` needs a `message`. Lower-case and
   * fragmentary on purpose: a screen printing it instead of `t(reason)` looks
   * obviously wrong rather than merely untranslated.
   */
  const detail = denialDetail('access.denied.permissionMissing', { permission: 'giftCards.read' });

  assert.equal(detail, 'no assigned role grants "giftCards.read"');
  assert.ok(!detail.endsWith('.'), 'a fragment, not a sentence');
  assert.notEqual(EN['access.denied.permissionMissing'], detail);
});

test('the transport forwards the key, and the screen renders it', () => {
  /**
   * The two call sites that would make this batch cosmetic. The 403 branch
   * dropped everything but `message` — which is exactly how the sentence
   * reached a French merchant in English — and 55 screens read `error.message`
   * with no way to ask for anything else.
   */
  const main = source('../../main.ts');
  const branch = /if \(error instanceof AccessDeniedError\)[\s\S]*?\n    \}/.exec(main);
  assert.ok(branch, 'AccessDeniedError needs its own branch');
  assert.match(branch[0], /error\.reason/, 'the branch must send the refusal key');
  assert.match(branch[0], /error\.params/, 'and its values');

  // The platform guard's own 403 shares that key rather than inventing a second
  // English sentence for the same fact.
  assert.match(main, /permissionRefusal = \(permission: string\)/);
  assert.match(main, /'access\.denied\.permissionMissing',\n\s*\{ permission \}/);
  assert.doesNotMatch(main, /This action needs "\$\{permission\}"/);

  const api = source('../../../../web/lib/api.ts');
  assert.match(api, /export function refusal/, 'the web side needs one place that picks the key');
  assert.match(api, /error\.reason/);

  const state = source('../../../../web/components/ErrorState.tsx');
  assert.match(state, /t\(message, namedValues\(t, messageValues\)\)/, 'the screen must interpolate a keyed refusal');
});

test('a suspended store refuses everybody, before their role is looked at', async () => {
  const evaluator = new AccessEvaluator(ports({ isStoreSuspended: async () => true }));
  for (const permissions of [['catalog.read'], []]) {
    const decision = await evaluator.evaluate({
      context: context({ permissions }),
      permission: 'catalog.read',
    });
    assert.equal(decision.allowed, false);
    assert.equal(decision.key, 'access.denied.storeSuspended');
  }
});
