/**
 * Auth · tests/platform-tenancy.test.mjs
 * The operator's rules that a running stack cannot conveniently show: the last
 * operator, a race lost at the write, and where a module's answer came from.
 * Reach — the admin, the storefront, sessions — is `platform-tenancy.e2e`.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { platformListRequest, platformTenancyRoutes } from '../../../dist/auth/api/index.js';
import { AuthenticationError, AuthService, PlatformTenancyService } from '../../../dist/auth/application/index.js';
import { REASON_MAX_LENGTH, assertMaySuspendUser, requireReason } from '../../../dist/auth/domain/index.js';
import { authManifest } from '../../../dist/auth/auth.manifest.js';

const refusal = (reason) => (error) => error.reason === reason;

const service = (repository = {}, ports = {}) => {
  const seen = { forgotten: [], audited: [], spaced: [], changed: false };
  const tenancy = new PlatformTenancyService({
    repository: {
      storeStatus: async () => 'active',
      userStatus: async () => 'active',
      history: async () => [],
      findStore: async (id) => ({
        id, name: 'S', handle: 's', domains: [], owner: null,
        storeDecisions: new Set(['c']),
      }),
      changeStoreStatus: async () => (seen.changed = true),
      ...repository,
    },
    modules: () => ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => ({ id, label: id })),
    // `f` has a row that only carries a store list: on file, and undecided.
    moduleReleases: async () => ['b', 'd', 'f'].map((moduleId) => ({ moduleId, decided: moduleId !== 'f' })),
    moduleAvailability: async (_store, id) =>
      id === 'd' || id === 'f'
        ? { available: false, blockedBy: 'platform', reason: 'Broken.' }
        : { available: true },
    isEntitled: async (_store, id) => id !== 'e',
    spaceOutWebhooks: async (id) => seen.spaced.push([id, seen.changed]),
    forgetStorefront: async (id) => seen.forgotten.push(id),
    audit: async (event) => seen.audited.push(event.action),
    now: () => new Date(0),
    ...ports,
  });
  return { tenancy, seen };
};

test('the last person able to manage users cannot be suspended', () => {
  const facts = { actorId: 'a', targetId: 'b', targetIsOperator: true };
  assert.throws(
    () => assertMaySuspendUser({ ...facts, othersWhoCanManageUsers: 0 }),
    refusal('platform.refusal.lastOperator'),
  );
  assert.doesNotThrow(() => assertMaySuspendUser({ ...facts, othersWhoCanManageUsers: 1 }));
  assert.doesNotThrow(() =>
    assertMaySuspendUser({ ...facts, targetIsOperator: false, othersWhoCanManageUsers: 0 }));
});

test('an operator cannot suspend themselves, however many others there are', () => {
  assert.throws(
    () => assertMaySuspendUser({ actorId: 'a', targetId: 'a', targetIsOperator: true, othersWhoCanManageUsers: 9 }),
    refusal('platform.refusal.self'),
  );
});

test('a reason is trimmed, required and bounded', () => {
  assert.equal(requireReason('  Fraud.  '), 'Fraud.');
  for (const raw of [undefined, null, 7, '', '  \n ']) {
    assert.throws(() => requireReason(raw), refusal('platform.refusal.reasonRequired'));
  }
  assert.throws(() => requireReason('x'.repeat(REASON_MAX_LENGTH + 1)), refusal('platform.refusal.reasonTooLong'));
});

test('losing the race at the write is a conflict, with nothing audited or forgotten', async () => {
  const { tenancy, seen } = service({ changeStoreStatus: async () => false });
  await assert.rejects(
    tenancy.setStoreSuspended({ storeId: 's', suspend: true, reason: 'x', actorId: 'a' }),
    refusal('platform.refusal.storeStatus'),
  );
  assert.deepEqual([seen.forgotten, seen.audited], [[], []]);
});

test('a suspension forgets what the storefront had cached, before it answers', async () => {
  const { tenancy, seen } = service();
  await tenancy.setStoreSuspended({ storeId: 's', suspend: true, reason: 'x', actorId: 'a' });
  assert.deepEqual([seen.forgotten, seen.audited], [['s'], ['platform.store.suspended']]);
  assert.deepEqual(seen.spaced, [], 'nothing is rescheduled on the way in');
});

test('a reopening store has its waiting webhooks spaced out before it is active', async () => {
  const { tenancy, seen } = service({ storeStatus: async () => 'paused' });
  await tenancy.setStoreSuspended({ storeId: 's', suspend: false, reason: 'x', actorId: 'a' });
  assert.deepEqual(seen.spaced, [['s', false]]);
});

test('only the operator’s repository writes a store’s status', () => {
  /**
   * `paused` is both the column's old value and what "suspended" is stored as.
   * That is safe while nothing a merchant can reach writes it; the day a
   * "pause my store" feature does, the two need separate columns.
   */
  const root = new URL('../../', import.meta.url);
  const writers = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.ts'))
    .filter((file) => {
      const text = readFileSync(new URL(file, root), 'utf8');
      return [...text.matchAll(/'stores'[^;]*?\.(?:update|insert)\(([\s\S]*?)\);/g)].some((match) =>
        /\bstatus\b/.test(match[1]),
      ) || /UPDATE\s+`?stores`?\s/i.test(text) || /moveStatus\(\s*tx,\s*'stores'/.test(text);
    });
  assert.deepEqual(writers.sort(), [
    'auth/infrastructure/identity.repository.ts', // creates a store, as `active`
    'auth/infrastructure/platform-tenancy.repository.ts',
  ]);
});

test('each module says which level decided it', async () => {
  const { modules } = await service().tenancy.store('s');
  assert.deepEqual(
    modules.map((entry) => [entry.moduleId, entry.available, entry.decidedBy]),
    [['a', true, 'default'], ['b', true, 'platform'], ['c', true, 'store'], ['d', false, 'platform'], ['e', false, 'plan'], ['f', false, 'undecided']],
  );
  assert.equal(modules.at(-1).reason, null, 'nobody wrote a reason, so none is shown');
});

test('every route asks for a permission only an operator can hold', () => {
  const declared = new Map(authManifest.permissions.map((entry) => [entry.key, entry.categories]));
  for (const route of platformTenancyRoutes(service().tenancy)) {
    assert.deepEqual(declared.get(route.permission), ['platform'], `${route.path} → ${route.permission}`);
  }
});

test('status arrives either way, and nonsense is named rather than ignored', () => {
  const ask = (query) => platformListRequest(new URLSearchParams(query), ['active', 'paused'], ['createdAt', 'name']);
  assert.equal(ask('status=paused').status, 'paused');
  assert.deepEqual(
    [ask('query=status:paused shop').status, ask('query=status:paused shop').text],
    ['paused', 'shop'],
  );
  for (const bad of ['status=gone', 'query=plan:gold', 'order=secret asc']) {
    assert.throws(() => ask(bad), refusal('platform.refusal.unknownFilter'), bad);
  }
});

test('a sign-in begun before the suspension cannot be finished after it', async () => {
  const flow = {
    rid: 'r', step: 'store-select', userId: 'u', attempts: 0, returnPath: null,
    startedAt: new Date(), expiresAt: new Date(Date.now() + 60_000),
  };
  const auth = new AuthService(
    { findUserById: async () => ({ id: 'u', status: 'suspended' }), membershipsFor: async () => [] },
    { create: async () => assert.fail('a session was issued') },
    { find: async () => flow },
    { now: () => new Date() },
  );
  await assert.rejects(auth.completeLogin({ rid: 'r', device: {} }), AuthenticationError);
});
