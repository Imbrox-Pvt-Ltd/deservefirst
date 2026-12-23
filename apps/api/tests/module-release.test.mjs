/**
 * Tests · module-release.test.mjs
 * Off, selected stores, public — and what each may not do.
 *
 * The rules and the caching, against tables in memory. That every surface asks
 * these questions is a different claim, and `module-release.e2e.test.mjs` makes
 * it against a running API.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { beforeEach, describe, test } from 'node:test';

import {
  CacheService,
  MemoryCacheStore,
  ModuleStateService,
  modulesBehind,
} from '../dist/core/index.js';
import { mysqlDialect } from '../dist/core/list-engine/dialect.js';
import { makeExecutor } from './memory-executor.mjs';

const REQUIRES = { orders: ['catalog', 'auth', 'core'], storefront: ['catalog', 'content'], late: ['library'] };
const KNOWN = ['platform', 'auth', 'catalog', 'content', 'orders', 'storefront', 'ads', 'gift-cards', 'library', 'late'];

let executor;
let modules;

beforeEach(() => {
  executor = makeExecutor();
  executor.tables.set('stores', ['s1', 's2', 's3'].map((id) => ({ id })));
  modules = new ModuleStateService({
    executor,
    dialect: mysqlDialect,
    cache: new CacheService(new MemoryCacheStore()),
    known: () => KNOWN,
    requires: (id) => REQUIRES[id] ?? [],
    // `gift-cards` declares nothing, like a module that has just been deployed.
    initial: (id) => (KNOWN.slice(0, 7).includes(id) ? 'public' : undefined),
  });
});

const refusal = (reason, params) => (error) => {
  assert.equal(error.name, 'ModuleStateError');
  assert.equal(error.status, 422);
  assert.equal(error.reason, reason);
  for (const [key, value] of Object.entries(params ?? {})) assert.equal(error.params[key], value);
  return true;
};

const releaseTo = async (moduleId, ...stores) => {
  await modules.changeReleasedStores(moduleId, { add: stores, remove: [] });
  await modules.setReleaseState(moduleId, 'selected');
};

describe('who has a module', () => {
  test('selected: a listed store does, another does not', async () => {
    await releaseTo('ads', 's1');
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), true);
    assert.equal(await modules.isEnabledForStore('s2', 'ads'), false);
    assert.equal((await modules.availability('s2', 'ads')).blockedBy, 'platform');
    assert.equal(await modules.isEnabledPlatformWide('ads'), true);
  });

  test('off beats both the allow-list and a store that turned it on', async () => {
    await releaseTo('ads', 's1');
    await modules.setStoreState('s1', 'ads', true);
    await modules.setReleaseState('ads', 'off', { reason: 'Incident' });
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), false);
    await assert.rejects(modules.setStoreState('s1', 'ads', true), refusal('module.release.offEverywhere'));
  });

  test('a store toggle narrows a release and never widens one', async () => {
    await releaseTo('ads', 's1');
    await modules.setStoreState('s1', 'ads', false);
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), false);
    await assert.rejects(modules.setStoreState('s2', 'ads', true), refusal('module.release.notReleasedHere'));
  });

  test('rows written before release states keep the access they gave', async () => {
    executor.tables.set('platform_module_states', [
      { handle: 'ads', enabled: 1, release_state: null, reason: null },
      { handle: 'orders', enabled: 0, release_state: null, reason: 'Old incident' },
    ]);
    const byId = await modules.availableModules('s1');
    assert.equal(byId.has('ads'), true);
    assert.equal(byId.has('orders'), false);
  });

  test('a module nobody decided about is what it declares, and off when it declares nothing', async () => {
    const listed = async (id) => (await modules.platformOverview()).find((m) => m.moduleId === id);
    assert.equal(await modules.isEnabledForStore('s1', 'gift-cards'), false);
    assert.equal(await modules.isEnabledForStore('s1', 'never-heard-of-it'), false);
    const waiting = await listed('gift-cards');
    assert.deepEqual([waiting.releaseState, waiting.decided, waiting.disabledReason], ['off', false, null]);
    assert.deepEqual([(await listed('content')).releaseState, (await listed('content')).decided], ['public', false]);

    await modules.setReleaseState('gift-cards', 'public');
    assert.equal(await modules.isEnabledForStore('s1', 'gift-cards'), true);
    assert.equal((await listed('gift-cards')).decided, true);
  });

  test('a new store has what is released to everybody, and not what is released to some', async () => {
    assert.equal((await modules.modulesForNewStores()).includes('content'), true);
    await releaseTo('ads', 's1');
    assert.equal((await modules.modulesForNewStores()).includes('ads'), false);
    await modules.setReleaseState('ads', 'public');
    assert.equal((await modules.modulesForNewStores()).includes('ads'), true);
  });

  test('both kinds of change advance the version, and choosing stores decides nothing', async () => {
    const ads = async () => (await modules.platformOverview()).find((m) => m.moduleId === 'gift-cards');
    assert.equal((await ads()).version, 0);
    const chosen = await modules.changeReleasedStores('gift-cards', { add: ['s1'], remove: [] }, { expectedVersion: 0 });
    assert.equal(chosen.version, 1);
    assert.deepEqual([(await ads()).decided, (await ads()).releaseState], [false, 'off']);
    assert.equal(await modules.setReleaseState('gift-cards', 'selected', { expectedVersion: 1 }), 2);
    const same = await modules.changeReleasedStores('gift-cards', { add: ['s1'], remove: [] }, { expectedVersion: 2 });
    assert.equal(same.version, 2, 'nothing changed');

    const stale = (error) => error.status === 409 && error.reason === 'module.release.conflict';
    await assert.rejects(modules.setReleaseState('gift-cards', 'public', { expectedVersion: 1 }), stale);
    await assert.rejects(
      modules.changeReleasedStores('gift-cards', { add: ['s2'], remove: [] }, { expectedVersion: 1 }),
      stale,
    );
    assert.deepEqual([(await ads()).version, (await ads()).releaseState], [2, 'selected']);
    assert.equal(executor.tables.get('platform_module_stores').length, 1);
  });

  test('selected, off, selected again: the same stores', async () => {
    await releaseTo('ads', 's1');
    await modules.setReleaseState('ads', 'off', { reason: 'Incident' });
    await modules.setReleaseState('ads', 'selected');
    assert.deepEqual(
      [await modules.isEnabledForStore('s1', 'ads'), await modules.isEnabledForStore('s2', 'ads')],
      [true, false],
    );
  });

  test('a state this code cannot read is off, not public', async () => {
    executor.tables.set('platform_module_states', [{ handle: 'ads', enabled: 1, release_state: 'beta' }]);
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), false);
  });
});

describe('what may not be changed', () => {
  test('modules the platform stands on have no switch, at either level', async () => {
    for (const id of ['platform', 'auth']) {
      await assert.rejects(modules.setReleaseState(id, 'off', { reason: 'x' }), refusal('module.release.notSwitchable'));
      await assert.rejects(modules.setReleaseState(id, 'selected'), refusal('module.release.notSwitchable'));
      await assert.rejects(modules.setStoreState('s1', id, false), refusal('module.release.notSwitchable'));
      await modules.setReleaseState(id, 'public');
    }
  });

  test('a store cannot leave a module on without what it needs', async () => {
    await assert.rejects(
      modules.setStoreState('s1', 'catalog', false),
      refusal('module.release.storeRequiredBy', { dependents: 'orders, storefront' }),
    );
    for (const id of ['orders', 'storefront', 'catalog']) await modules.setStoreState('s1', id, false);
    await assert.rejects(
      modules.setStoreState('s1', 'orders', true),
      refusal('module.release.storeRequires', { dependencies: 'catalog' }),
    );
    assert.equal(await modules.isEnabledForStore('s1', 'orders'), false);
    assert.equal(await modules.isEnabledForStore('s2', 'catalog'), true);
    for (const id of ['catalog', 'orders']) await modules.setStoreState('s1', id, true);
    assert.equal(await modules.isEnabledForStore('s1', 'orders'), true);
  });

  test('a module this store does not have cannot refuse its switch', async () => {
    // Only `library` is released; `late` needs it and is waiting.
    await modules.setReleaseState('library', 'public');
    await modules.setStoreState('s1', 'library', false);
    assert.equal(await modules.isEnabledForStore('s1', 'library'), false);

    // Released to another store, it is still not in this one.
    await modules.setStoreState('s1', 'library', true);
    await releaseTo('late', 's2');
    await modules.setStoreState('s1', 'library', false);
    await assert.rejects(
      modules.setStoreState('s2', 'library', false),
      refusal('module.release.storeRequiredBy', { dependents: 'late' }),
    );
  });

  test('what was waiting does not arrive later without what it needs', async () => {
    await modules.setReleaseState('library', 'public');
    await modules.setStoreState('s1', 'library', false);
    await modules.setReleaseState('late', 'public');
    assert.equal(await modules.isEnabledForStore('s1', 'late'), false, 'late has no library here');
    assert.equal(await modules.isEnabledForStore('s2', 'late'), true);

    await assert.rejects(modules.setStoreState('s1', 'late', true), refusal('module.release.storeRequires'));
    for (const id of ['library', 'late']) await modules.setStoreState('s1', id, true);
    assert.equal(await modules.isEnabledForStore('s1', 'late'), true);
  });

  test('off and on again leaves no trace on what was waiting', async () => {
    await modules.setReleaseState('library', 'public');
    for (const on of [false, true]) await modules.setStoreState('s1', 'library', on);
    await modules.setReleaseState('late', 'public');
    assert.equal(await modules.isEnabledForStore('s1', 'late'), true);
  });

  test('a module something still needs cannot be taken away', async () => {
    await assert.rejects(
      modules.setReleaseState('catalog', 'off', { reason: 'x' }),
      refusal('module.release.requiredBy', { dependents: 'orders, storefront' }),
    );
    await assert.rejects(modules.setReleaseState('catalog', 'selected'), refusal('module.release.requiredBy'));
    assert.equal(await modules.isEnabledForStore('s1', 'catalog'), true);
    assert.equal(executor.tables.get('platform_module_states_timeline')?.length ?? 0, 0);
  });

  test('a module cannot be released where what it needs is missing', async () => {
    await modules.setReleaseState('orders', 'off', { reason: 'later' });
    await modules.setReleaseState('storefront', 'off', { reason: 'later' });
    await releaseTo('catalog', 's1', 's2');
    await assert.rejects(modules.setReleaseState('orders', 'public'), refusal('module.release.requires'));

    await releaseTo('orders', 's1');
    await assert.rejects(
      modules.changeReleasedStores('orders', { add: ['s3'], remove: [] }),
      refusal('module.release.requires', { dependencies: 'catalog' }),
    );
    await assert.rejects(
      modules.changeReleasedStores('catalog', { add: [], remove: ['s1'] }),
      refusal('module.release.requiredBy', { dependents: 'orders' }),
    );
    await modules.changeReleasedStores('catalog', { add: [], remove: ['s2'] });
  });

  test('a store that does not exist is named, and nothing is written', async () => {
    await assert.rejects(
      modules.changeReleasedStores('ads', { add: ['s1', 'ghost'], remove: [] }),
      refusal('module.release.unknownStores', { stores: 'ghost' }),
    );
    assert.equal(executor.tables.get('platform_module_stores')?.length ?? 0, 0);
  });
});

describe('the caches', () => {
  test('a warm request reads nothing, for any module', async () => {
    await modules.isEnabledForStore('s1', 'ads');
    executor.reads.length = 0;
    await Promise.all(KNOWN.map((id) => modules.isEnabledForStore('s1', id)));
    await modules.availableModules('s1');
    assert.deepEqual(executor.reads, []);
  });

  test('a storefront page asking about six modules costs three reads cold and none warm', async () => {
    const page = () =>
      Promise.all(KNOWN.slice(1, 7).map((id) => modules.isEnabledForStore('s2', id)));
    assert.equal((await page()).length, 6);
    assert.equal(executor.reads.length, 3);
    for (let request = 0; request < 20; request += 1) await page();
    assert.equal(executor.reads.length, 3);
  });

  test('concurrent cold requests share one read of each table', async () => {
    await Promise.all(Array.from({ length: 40 }, () => modules.isEnabledForStore('s1', 'ads')));
    assert.deepEqual([...executor.reads].sort(), [
      'platform_module_states', 'platform_module_stores', 'store_module_states',
    ]);
  });

  test('every change is seen by the next read', async () => {
    const has = (store) => modules.isEnabledForStore(store, 'ads');
    await releaseTo('ads', 's1');
    assert.deepEqual([await has('s1'), await has('s2')], [true, false]);
    await modules.changeReleasedStores('ads', { add: ['s2'], remove: ['s1'] });
    assert.deepEqual([await has('s1'), await has('s2')], [false, true]);
    await modules.setStoreState('s2', 'ads', false);
    assert.equal(await has('s2'), false);
  });

  test('a read already under way cannot put the old answer back', async () => {
    let release;
    let reached;
    const started = new Promise((resolve) => { reached = resolve; });
    executor.beforeRead = async (table) => {
      if (table !== 'platform_module_states') return;
      executor.beforeRead = async () => {};
      reached();
      await new Promise((resolve) => { release = resolve; });
    };
    const slow = modules.isEnabledForStore('s1', 'ads');
    await started;
    await modules.setReleaseState('ads', 'off', { reason: 'Incident' });
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), false);
    release();
    await slow;
    assert.equal(await modules.isEnabledForStore('s1', 'ads'), false);
  });
});

test('each change is recorded: who, old, new and why', async () => {
  await modules.setReleaseState('ads', 'off', { reason: 'Incident 7', actorId: 'op-1' });
  await modules.changeReleasedStores('ads', { add: ['s1'], remove: [] }, { actorId: 'op-1' });
  const [state, stores] = executor.tables.get('platform_module_states_timeline');
  assert.equal(state.actor_id, 'op-1');
  assert.equal(state.owner_id, 'ads');
  assert.deepEqual(JSON.parse(state.changes), [
    { field: 'releaseState', from: 'public', to: 'off' },
    { field: 'reason', from: null, to: 'Incident 7' },
  ]);
  assert.deepEqual(JSON.parse(stores.changes)[0], { field: 'stores', from: [], to: ['s1'] });
});

test('hand-registered routes name their module, and operator routes name none', () => {
  assert.deepEqual(modulesBehind('/partners/p1/apps/a1/functions'), ['apps', 'developer', 'functions']);
  assert.deepEqual(modulesBehind('/partners/p1/versions/v1/release'), ['apps', 'developer']);
  assert.deepEqual(modulesBehind('/oauth/token'), ['apps']);
  assert.deepEqual(modulesBehind('/billing/charges'), ['billing', 'apps']);
  assert.deepEqual(modulesBehind('/platform/module-states/apps'), []);
  assert.deepEqual(modulesBehind('/platform/apps'), []);
  assert.deepEqual(modulesBehind('/partners/p1/staff'), []);
});

/** Every partner and app route registered by hand, and the modules it answers for. */
const OWNERS = {
  'partners': [],
  'partners/:partnerId': [],
  'partners/:partnerId/module-access': [],
  'partners/:partnerId/search': [],
  'partners/:partnerId/staff': [],
  'partners/:partnerId/staff/:staffId': [],
  'partners/:partnerId/stores': [],
  'partners/:partnerId/stores/:storeId/transfer': [],
  'partners/:partnerId/apps': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId/automation-tokens': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId/automation-tokens/:id': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId/health': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId/versions': ['apps', 'developer'],
  'partners/:partnerId/versions/:versionId': ['apps', 'developer'],
  'partners/:partnerId/versions/:versionId/release': ['apps', 'developer'],
  'partners/:partnerId/apps/:appId/functions': ['apps', 'developer', 'functions'],
  'partners/:partnerId/apps/:appId/functions/:id/disable': ['apps', 'developer', 'functions'],
  'functions/points': ['functions'],
  'oauth/authorize': ['apps'],
  'oauth/token': ['apps'],
  'oauth/scopes': ['apps'],
  'apps/installations/self': ['apps'],
  'billing/charges': ['billing', 'apps'],
  'billing/charges/:id/usage': ['billing', 'apps'],
};

test('every partner and app route in main.ts has a decided owner', () => {
  const source = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8');
  const routes = new Set(
    [...source.matchAll(/app\.\w+\(\s*`\/\$\{API_VERSION\}\/((?:partners|oauth|apps|functions|billing)[^`$]*)`/g)]
      .map((match) => match[1]),
  );
  assert.deepEqual([...routes].sort(), Object.keys(OWNERS).sort(), 'a new route needs a module here');
  for (const [route, owners] of Object.entries(OWNERS)) {
    assert.deepEqual(modulesBehind(`/${route}`), owners, route);
  }
});
