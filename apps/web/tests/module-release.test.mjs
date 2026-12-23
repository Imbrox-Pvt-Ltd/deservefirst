/**
 * Web · tests/module-release.test.mjs
 * What an operator is told before a module is taken away from stores.
 *
 * The sentences are only as true as the sets behind them. The cases that matter
 * most are the ones where the honest answer is "more than I can name": a list
 * loaded one page deep must never be presented as everybody affected.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { filterModules, nameModules, releaseImpact, saveRelease } from '../lib/module-release.ts';

const store = (id) => ({ storeId: id, name: id.toUpperCase(), handle: id });
const [a, b, c] = ['a', 'b', 'c'].map(store);
const change = (over) => ({
  from: 'selected', to: 'selected', saved: [a, b], savedComplete: true, added: [], removed: [], ...over,
});
const ids = (affected) => affected.stores.map((entry) => entry.storeId);

test('public to off takes it from every store', () => {
  assert.deepEqual(releaseImpact(change({ from: 'public', to: 'off' })).losing, { kind: 'all' });
});

test('public to selected keeps only the list as it will stand', () => {
  const { losing } = releaseImpact(change({ from: 'public', added: [c], removed: [a] }));
  assert.equal(losing.kind, 'allExcept');
  assert.deepEqual(ids(losing), ['b', 'c']);
});

test('public to an empty selection is everybody, not "everybody except nobody"', () => {
  const { losing } = releaseImpact(change({ from: 'public', saved: [] }));
  assert.deepEqual(losing, { kind: 'all' });
});

test('selected to off names the list, and says when it is not all of it', () => {
  assert.deepEqual(releaseImpact(change({ to: 'off' })).losing, {
    kind: 'named', stores: [a, b], more: false,
  });
  assert.equal(releaseImpact(change({ to: 'off', savedComplete: false })).losing.more, true);
});

test('a list that failed to load is never reported as nobody losing access', () => {
  const { losing } = releaseImpact(change({ to: 'off', saved: [], savedComplete: false }));
  assert.equal(losing.kind, 'named');
});

test('editing the list touches only the stores edited', () => {
  const { losing, gaining } = releaseImpact(change({ added: [c], removed: [a] }));
  assert.deepEqual(ids(losing), ['a']);
  assert.deepEqual(ids(gaining), ['c']);
});

test('widening a release takes nothing from anybody', () => {
  for (const [from, to] of [['off', 'public'], ['off', 'selected'], ['selected', 'public']]) {
    assert.equal(releaseImpact(change({ from, to })).losing.kind, 'none', `${from} to ${to}`);
  }
});

test('search ignores case and accents, and combines with the state', () => {
  const modules = [
    { moduleId: 'files', label: 'Téléchargements', description: '', releaseState: 'public' },
    { moduleId: 'ads', label: 'Ads', description: 'Promote apps', releaseState: 'off' },
  ];
  const found = (query, state) => filterModules(modules, query, state).map((m) => m.moduleId);
  assert.deepEqual(found('telecharg', null), ['files']);
  assert.deepEqual(found('PROMOTE', null), ['ads']);
  assert.deepEqual(found('promote', 'public'), []);
  assert.deepEqual(found('', 'off'), ['ads']);
});

/** Keys built from a value are invisible to a sweep for literal `t('…')` calls. */
test('every sentence an impact can need exists in both languages', () => {
  const suffixes = ['', '.count', '.more', '.unlisted'];
  const keys = [
    'platform.impact.losing.none', 'platform.impact.losing.all', 'platform.impact.gaining.all',
    ...['losing', 'gaining'].flatMap((side) =>
      ['named', 'allExcept'].flatMap((kind) =>
        suffixes.map((suffix) => `platform.impact.${side}.${kind}${suffix}`))),
    ...['off', 'selected', 'public'].flatMap((state) => [
      `platform.modules.state.${state}`, `platform.module.release.${state}.help`,
      `platform.confirm.${state}`, `platform.confirm.${state}.action`,
    ]),
  ];
  for (const key of keys) {
    assert.ok(EN[key], `en ${key}`);
    assert.ok(FR[key], `fr ${key}`);
  }
});

test('a failed read reaches every operator screen as an error, not as an empty list', () => {
  for (const screen of ['modules', 'apps', 'reviews', 'explorer']) {
    const page = readFileSync(new URL(`../app/platform/${screen}/page.tsx`, import.meta.url), 'utf8');
    assert.match(page, /catch \(error\) \{\s*return \(\s*<PlatformLoadError/, screen);
  }
});

test('a refusal names modules by label, and falls back to the id', () => {
  const labels = new Map([['customers', 'Customers'], ['orders', 'Requests']]);
  const refused = nameModules(
    { message: 'module.release.requiredBy', messageValues: { module: 'customers', dependents: 'orders, unheard-of', limit: 5 } },
    labels,
  );
  assert.deepEqual(refused.messageValues, { module: 'Customers', dependents: 'Requests, unheard-of', limit: 5 });

  const other = { message: 'fetch failed', messageValues: { module: 'customers' } };
  assert.equal(nameModules(other, labels), other);
});

/** Answers each write from a list; an Error in it is thrown. */
const api = (...answers) => {
  const sent = [];
  const put = async (path, body) => {
    sent.push([path.split('/').pop(), body.expectedVersion]);
    const answer = answers.shift();
    if (answer instanceof Error) throw answer;
    return answer;
  };
  return { put, sent };
};
const edit = { state: { releaseState: 'selected' }, expectedVersion: 4, add: ['a'], remove: [] };

test('the list is written before the state, on the version the list came back with', async () => {
  const { put, sent } = api({ moduleId: 'orders', version: 5 }, [{ moduleId: 'orders', version: 6 }]);
  assert.deepEqual(await saveRelease(put, 'orders', edit), { ok: true, version: 6 });
  assert.deepEqual(sent, [['stores', 4], ['orders', 5]]);
});

test('a save that half happened says which half, and where it now stands', async () => {
  const cause = Object.assign(new Error('refused'), { status: 422 });
  const { put } = api({ moduleId: 'orders', version: 5 }, cause);
  assert.deepEqual(await saveRelease(put, 'orders', edit), {
    ok: false, cause, storesSaved: true, conflict: false, version: 5,
  });
});

test('a change somebody else made first is a conflict, and nothing more is sent', async () => {
  const cause = Object.assign(new Error('changed'), { status: 409 });
  const { put, sent } = api(cause);
  assert.deepEqual(await saveRelease(put, 'orders', edit), {
    ok: false, cause, storesSaved: false, conflict: true, version: 4,
  });
  assert.equal(sent.length, 1);
});
