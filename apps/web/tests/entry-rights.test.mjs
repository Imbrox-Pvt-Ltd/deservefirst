/**
 * Web · tests/entry-rights.test.mjs
 * An entry's form offers what the person may do: an author no visibility, a
 * reader nothing to change.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, api, element, mount, one, source } from './mount.mjs';
import { definition, entry, props } from './entry-form.mjs';

let leave = async () => {};
afterEach(() => leave());

const open = async (rights) => {
  api(() => entry);
  leave = await mount(element(source('components/MetaobjectEntryForm.tsx').MetaobjectEntryForm, { ...props, definition, rights }));
  const button = (words) => all('Button', ({ children }) => children === words)[0];
  return {
    actions: one('Page').secondaryActions.map(({ content }) => content),
    shows: !button('cms.schedule.set').disabled,
    types: all('TextField', ({ label }) => /Name/.test(label)).every(({ disabled }) => !disabled),
    told: all('Banner', ({ title }) => title === 'cms.readOnly.title').length === 1,
  };
};

const WRITING = ['cms.preview', 'page.duplicate', 'metaobject.entry.delete'];

for (const [who, rights, expected] of [
  ['an editor', { manage: true, publish: true }, { actions: WRITING, shows: true, types: true, told: false }],
  ['an author', { manage: true, publish: false }, { actions: WRITING, shows: false, types: true, told: false }],
  ['a reader', { manage: false, publish: false }, { actions: ['cms.preview'], shows: false, types: false, told: true }],
]) {
  test(`${who} is offered what they may do`, async () => {
    assert.deepEqual(await open(rights), expected);
  });
}
