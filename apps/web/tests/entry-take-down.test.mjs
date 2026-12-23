/**
 * Web · tests/entry-take-down.test.mjs
 * Unpublishing an entry says what will lose it, before it does.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const definition = { id: 'd', type: 'person', name: 'Person', version: 1, fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null }] };
const entry = { id: 'e', definitionId: 'd', handle: 'ann', displayName: 'Ann', status: 'published', version: 3, values: { name: 'Ann' } };
const post = { kind: 'post', id: 'p', parentId: 'b', title: 'A post' };

let leave = async () => {};
afterEach(() => leave());

const open = async (usedIn) => {
  api(() => ({ ...entry, status: 'draft', version: 4 }));
  leave = await mount(element(source('components/MetaobjectEntryForm.tsx').MetaobjectEntryForm, { handle: 'shop', definition, entry, usedIn, rights: { manage: true, publish: true } }));
  await act(() => one('Page').secondaryActions[0].onAction());
};
const dialog = () => all('Modal', (props) => props.open);
const writes = () => asked.filter(({ method }) => method === 'PATCH');

test('an entry a post shows is taken down only after the post is named', async () => {
  await open([post]);
  assert.equal(writes().length, 0);
  assert.equal(all('Link', (props) => props.children === 'A post').length, 2);
  await act(() => dialog()[0].primaryAction.onAction());
  assert.deepEqual(writes()[0].body, { version: 3, status: 'draft' });
});

test('one that nothing shows is taken down at once', async () => {
  await open([]);
  assert.equal(dialog().length, 0);
  assert.equal(writes().length, 1);
});

test('not knowing is said, and asked about', async () => {
  await open(null);
  assert.equal(writes().length, 0);
  assert.ok(all('Text').some(({ children }) => children === 'metaobject.takeDown.unknown'));
});
