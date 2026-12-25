/**
 * Web · tests/entry-take-down.test.mjs
 * Setting an entry as draft says what will lose it, before it does.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';
import { choose, entry, props } from './entry-form.mjs';

const live = { ...entry, status: 'published', publishedAt: '2020-01-01T00:00:00.000Z' };
const post = { kind: 'post', id: 'p', parentId: 'b', title: 'A post' };

let leave = async () => {};
afterEach(() => leave());

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');

const open = async (usedIn) => {
  asked.length = 0;
  api(({ path }) => (/revisions/.test(path ?? '') ? [] : { ...live, status: 'draft', version: 4 }));
  leave = await mount(element(MetaobjectEntryForm, { ...props, entry: live, usedIn }));
  await act(() => choose('draft'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
};
const dialog = () => all('Modal', (shown) => shown.open);
const writes = () => asked.filter(({ method }) => method === 'PATCH');

test('an entry a post shows is a draft again only after the post is named', async () => {
  await open([post]);
  assert.equal(writes().length, 0);
  assert.equal(all('Link', (link) => link.children === 'A post').length, 1, 'in the question');
  assert.equal(all('SettingsRow', ({ name }) => name === 'A post').length, 1, 'under References');
  await act(() => dialog()[0].primaryAction.onAction());
  assert.deepEqual(writes()[0].body, { version: 3, status: 'draft' });
});

test('one that nothing shows is a draft again at once', async () => {
  await open([]);
  assert.equal(dialog().length, 0);
  assert.equal(writes().length, 1);
});

test('not knowing is said, and asked about', async () => {
  await open(null);
  assert.equal(writes().length, 0);
  assert.ok(all('Text').some(({ children }) => children === 'metaobject.takeDown.unknown'));
});
