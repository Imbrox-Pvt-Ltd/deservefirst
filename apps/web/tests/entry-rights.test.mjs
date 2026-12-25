/**
 * Web · tests/entry-rights.test.mjs
 * An entry's form offers what the person may do: an author no visibility, a
 * reader nothing to change.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, refuse, source } from './mount.mjs';
import { definition, entry, props } from './entry-form.mjs';

let leave = async () => {};
afterEach(() => leave());

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');

const open = async (rights, more = {}) => {
  api(() => entry);
  leave = await mount(element(MetaobjectEntryForm, { ...props, definition, rights, entry: { ...entry, ...more } }));
  return {
    actions: [...one('Page').secondaryActions, ...one('Page').moreActions].map(({ content }) => content),
    shows: !all('Button', ({ accessibilityLabel }) => /^cms\.schedule\.(set|edit)$/.test(accessibilityLabel))[0].disabled,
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

for (const [state, publishedAt] of [['live', '2020-01-01T00:00:00.000Z'], ['scheduled', '2090-01-01T00:00:00.000Z']]) {
  test(`an author sees a ${state} entry read-only with the reason, before typing, and may copy it`, async () => {
    const seen = await open({ manage: true, publish: false }, { status: 'published', publishedAt });
    assert.deepEqual(seen, { actions: ['cms.preview', 'page.duplicate'], shows: false, types: false, told: true });
    assert.ok(all('Text').some(({ children }) => children === `content.live.${state}`));
  });

  test(`an editor writes a ${state} entry as before`, async () => {
    assert.deepEqual((await open({ manage: true, publish: true }, { status: 'published', publishedAt })).types, true);
  });
}

test('an entry that went live while its author was writing keeps the text, and gives it to a new draft', async () => {
  asked.length = 0;
  api(({ path, method }) => {
    if (method === 'PATCH') throw refuse(403, { code: 'forbidden', reason: 'content.live.live' });
    return /duplicate/.test(path) ? { ...entry, id: 'copy' } : null;
  });
  leave = await mount(element(MetaobjectEntryForm, { ...props, rights: { manage: true, publish: false } }));
  const name = () => one('TextField', ({ label }) => /Name/.test(label));
  await act(() => name().onChange('Ann of Cork'));
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(name().value, 'Ann of Cork');
  assert.ok(all('Text').some(({ children }) => children === 'content.live.live'));

  // Typed after the refusal, and still kept.
  await act(() => name().onChange('Ann of Kerry'));
  await act(() => one('Button', ({ children }) => children === 'entryEditor.keepAsDraft').onClick());
  const [copy] = asked.filter(({ method }) => method === 'POST');
  assert.equal(copy.path, '/content/metaobjects/e/duplicate');
  assert.equal(copy.body.values.name, 'Ann of Kerry');
});
