/**
 * Web · tests/entry-rights.test.mjs
 * An entry's form offers what the person may do: an author no Publish, a reader
 * nothing to change.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, api, element, mount, one, source } from './mount.mjs';

const definition = { id: 'd', type: 'person', name: 'Person', version: 1, fields: [{ key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null }] };
const entry = { id: 'e', definitionId: 'd', handle: 'ann', displayName: 'Ann', status: 'draft', version: 3, values: { name: 'Ann' } };

let leave = async () => {};
afterEach(() => leave());

const open = async (rights) => {
  api(() => entry);
  leave = await mount(element(source('components/MetaobjectEntryForm.tsx').MetaobjectEntryForm, { handle: 'shop', definition, entry, usedIn: [], rights }));
  return {
    actions: one('Page').secondaryActions.map(({ content }) => content),
    saves: !one('Page').primaryAction.disabled,
    types: all('TextField').every(({ disabled }) => !disabled),
    told: all('Banner', ({ title }) => title === 'cms.readOnly.title').length === 1,
  };
};

const PUBLISH = 'metaobject.entry.publish';
const DELETE = 'metaobject.entry.delete';

for (const [who, rights, expected] of [
  ['an editor', { manage: true, publish: true }, { actions: [PUBLISH, DELETE], saves: true, types: true, told: false }],
  ['an author', { manage: true, publish: false }, { actions: [DELETE], saves: true, types: true, told: false }],
  ['a reader', { manage: false, publish: false }, { actions: [], saves: false, types: false, told: true }],
]) {
  test(`${who} is offered what they may do`, async () => {
    assert.deepEqual(await open(rights), expected);
  });
}
