/**
 * Web · tests/policy-conflict.test.mjs
 * A policy somebody else saved first: refused, the typing stays, and it is still
 * there to be put back after the page was opened again.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { act, all, api, element, mount, one, source, toasts, window } from './mount.mjs';

const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { PolicySettings } = source('components/PolicySettings.tsx');
const { sortDraft, markOf } = source('lib/device-drafts.ts');

const policy = (policyType, body = '<p>Before</p>', version = 1) => ({
  id: policyType, policyType, title: policyType, handle: policyType, body, published: false, purpose: '', version,
});
const label = (kind) => `settings.policies.bodyLabel {"policy":"${kind}"}`;
const editor = (kind) => one('RichTextEditor', (props) => props.label === label(kind));
const press = (words, at = 0) => act(() => all('Button', (props) => props.children === words && !props.disabled).at(at).onClick());
const titles = () => all('Banner').map((props) => props.title);

let kept;
let sent;
let answer;
let reloads;
let unmount = async () => {};
const keptFetch = globalThis.fetch;

const open = async (...policies) => {
  unmount = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' },
    element(PolicySettings, { handle: 'shop', policies, canManage: true }))));
  await act(() => {});
};
const settled = () => act(() => new Promise((done) => setTimeout(done, 20)));

beforeEach(() => {
  kept = new Map();
  sent = [];
  reloads = 0;
  window.localStorage = {
    get length() { return kept.size; },
    key: (at) => [...kept.keys()][at] ?? null,
    getItem: (key) => kept.get(key) ?? null,
    setItem: (key, value) => void kept.set(key, value),
    removeItem: (key) => void kept.delete(key),
  };
  Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { locks: { request: async (_name, run) => run(), query: async () => ({ held: [] }) } } });
  window.location.reload = () => { reloads += 1; };
  api(() => null);
  globalThis.fetch = async (_url, init) => {
    sent.push(JSON.parse(init.body));
    return { json: async () => answer };
  };
});
afterEach(async () => {
  await unmount();
  unmount = async () => {};
  globalThis.fetch = keptFetch;
});

test('a save names the version the text was written over', async () => {
  await open(policy('refund', '<p>Before</p>', 4));
  await press('settings.policies.write');
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  answer = { ok: true, data: { title: 'refund', body: '<p>Mine</p>', version: 5 } };
  await press('settings.policies.save');
  await settled();
  assert.deepEqual(sent[0], { save: 'policy', args: ['refund', { version: 4, body: '<p>Mine</p>' }] });
  // Before the screen has been read again, the next save already names the new one.
  await press('settings.policies.edit');
  await act(() => editor('refund').onChange('<p>More</p>'));
  await press('settings.policies.save');
  await settled();
  assert.equal(sent[1].args[1].version, 5);
});

test('refused: the typing stays, Reload keeps it, and it is offered as the older one', async () => {
  await open(policy('refund'));
  await press('settings.policies.write');
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  answer = { ok: false, conflict: true, reason: 'state.staleWrite' };
  await press('settings.policies.save');
  await settled();
  assert.ok(titles().includes('cms.conflict.title'), titles().join());
  assert.equal(editor('refund').value, '<p>Mine</p>');

  await press('page.reload');
  await settled();
  assert.equal(reloads, 1);
  assert.equal(window.emit('beforeunload').event.defaultPrevented, false, 'nothing is asked: the text is kept');
  await unmount();
  assert.equal(kept.size, 1);

  await open(policy('refund', '<p>Theirs</p>', 2));
  assert.ok(titles()[0].startsWith('unsaved.device.reloaded.title'), titles().join());
  assert.equal(all('Text', (props) => props.children === 'unsaved.device.reloaded.body').length, 1);
  await press('unsaved.device.restore');
  await settled();
  assert.equal(editor('refund').value, '<p>Mine</p>');
  assert.equal(sent.length, 1, 'putting it back saves nothing');
  answer = { ok: true, data: { title: 'refund', body: '<p>Mine</p>', version: 3 } };
  await press('settings.policies.save');
  await settled();
  assert.equal(sent[1].args[1].version, 2, 'and the save names what is there now');
});

test('after a reload everything may go back, except over new typing or by a reader who may not change it', () => {
  const draft = { at: '', reloaded: true, fields: { body: { was: markOf('Before'), now: 'Mine' } } };
  const saved = { body: 'Theirs' };
  assert.deepEqual(sortDraft(draft, saved, saved), { safe: { body: 'Mine' }, behind: {} });
  assert.deepEqual(sortDraft(draft, saved, { body: 'New typing' }), { safe: {}, behind: { body: 'Mine' } });
  assert.deepEqual(sortDraft(draft, saved, saved, true), { safe: {}, behind: { body: 'Mine' } });
  assert.deepEqual(sortDraft({ ...draft, reloaded: false }, saved, saved), { safe: {}, behind: { body: 'Mine' } });
});

test('a saved policy is said once it is saved, and not when it was refused', async () => {
  toasts.length = 0;
  await open(policy('refund'));
  await press('settings.policies.write');
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  answer = { ok: false, conflict: true, reason: 'state.staleWrite' };
  await press('settings.policies.save');
  await settled();
  assert.deepEqual(toasts, []);
  answer = { ok: true, data: { title: 'refund', body: '<p>Mine</p>', version: 2 } };
  await press('settings.policies.save');
  await settled();
  assert.deepEqual(toasts, ['state.saved']);
});

test('a colleague’s version read again beside my typing does not become the one I name', async () => {
  const { useState } = await import('react');
  let turn;
  function Screen() {
    const [policies, set] = useState([policy('refund'), policy('privacy')]);
    turn = set;
    return element(PolicySettings, { handle: 'shop', policies, canManage: true });
  }
  unmount = await mount(element(UnsavedGuardProvider, null, element(Screen)));
  await press('settings.policies.write');
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  await act(() => turn([policy('refund', '<p>Theirs</p>', 2), policy('privacy')]));
  answer = { ok: false, conflict: true };
  await press('settings.policies.save');
  await settled();
  assert.deepEqual(sent[0].args[1], { version: 1, body: '<p>Mine</p>' });
});

test('a saved version can be put back, but not over something typed', async () => {
  const revision = { id: 'v1', pageVersion: 1, title: 'refund', body: '<p>Old</p>', authorName: 'Ann', reason: 'saved', restoredFromVersion: null, createdAt: '2026-01-01T00:00:00Z' };
  const asked = [];
  api(({ path, method }) => {
    asked.push(`${method ?? 'GET'} ${path}`);
    if (path.endsWith('/restore')) return { title: 'refund', body: '<p>Old</p>', version: 3 };
    return path.endsWith('/revisions') ? [revision] : null;
  });
  await open(policy('refund', '<p>Now</p>', 2));
  await press('settings.policies.write');
  await settled();
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  assert.equal(all('Button', (props) => props.children === 'page.versions.restore').length, 0);
  await act(() => editor('refund').onChange('<p>Now</p>'));
  await press('page.versions.restore');
  await settled();
  assert.ok(asked.some((line) => line.endsWith('/content/policies/refund/revisions/v1/restore')), asked.join('\n'));
  assert.equal(editor('refund').value, '<p>Old</p>');
});

test('after a save the list from before it offers nothing to restore', async () => {
  const revision = (id, body) => ({ id, pageVersion: 1, title: 'refund', body, authorName: 'Ann', reason: 'saved', restoredFromVersion: null, createdAt: '2026-01-01T00:00:00Z' });
  const restores = () => all('Button', (props) => props.children === 'page.versions.restore').length;
  let list = [revision('v1', '<p>Old</p>')];
  const saved = { title: 'refund', body: '<p>Mine</p>', version: 3 };
  api(({ path, method }) => (path.endsWith('/revisions') ? list : method === 'PATCH' ? saved : null));
  await open(policy('refund', '<p>Now</p>', 2));
  await press('settings.policies.write');
  await settled();
  assert.equal(restores(), 1);
  await act(() => editor('refund').onChange('<p>Mine</p>'));
  await press('settings.policies.save');
  await settled();

  // The new list has not come yet when the policy is opened again.
  const before = list;
  let come;
  list = new Promise((done) => { come = done; });
  await press('settings.policies.edit');
  await settled();
  assert.equal(restores(), 0);
  await act(() => come([revision('v2', '<p>Now</p>'), ...before]));
  await settled();
  assert.equal(restores(), 2);
});
