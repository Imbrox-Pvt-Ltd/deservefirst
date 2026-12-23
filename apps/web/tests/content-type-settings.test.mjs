/**
 * Web · tests/content-type-settings.test.mjs
 * What a content type's settings screen offers, sends and says when refused.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { NEW_CONTENT_TYPE } from '@deservefirst/contracts';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const field = (key, type) => ({ key, name: key, type, required: false, description: null });
const definition = {
  id: 'd', type: 'recipe', name: 'Recettes d’été', description: null, version: 4, displayNameKey: 'name',
  fields: [field('name', 'single_line_text'), field('photo', 'file_reference'), field('servings', 'integer')],
  hiddenFields: [], settings: NEW_CONTENT_TYPE,
};

let leave = async () => {};
afterEach(() => leave());

const open = async (over = {}, more = {}) => {
  leave = await mount(element(source('components/MetaobjectDefinitionDetail.tsx').MetaobjectDefinitionDetail, {
    handle: 'shop', definition: { ...definition, ...over }, entries: [], total: 0, contentTypes: [], canDefine: true, canAdd: true,
    pageInfo: { hasNextPage: false, hasPreviousPage: false, startCursor: null, endCursor: null }, ...more,
  }));
};
const named = (kind, label) => one(kind, (props) => props.label === label);
const save = () => act(() => one('Page').primaryAction.onAction());
const sent = () => asked.findLast(({ method }) => method === 'PATCH').body;

test('turning pages on proposes an address, and only what changed is sent', async () => {
  api(() => definition);
  await open();
  assert.equal(all('TextField', (props) => props.label === 'contentType.address').length, 0);
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(true));
  assert.equal(named('TextField', 'contentType.address').value, 'recettes-d-ete');
  await save();
  assert.deepEqual(sent().settings, { hasPages: true, address: 'recettes-d-ete' });
});

test('an address is kept while pages are off, and comes back with them', async () => {
  api(() => definition);
  await open({ settings: { ...NEW_CONTENT_TYPE, address: 'recipes' } });
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(true));
  assert.equal(named('TextField', 'contentType.address').value, 'recipes');
});

test('each setting offers only the fields that fit it', async () => {
  api(() => definition);
  await open({ settings: { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes' } });
  const offered = (label) => named('Select', label).options.map(({ value }) => value);
  assert.deepEqual(offered('contentType.thumbnailKey'), ['', 'photo']);
  assert.deepEqual(offered('contentType.seoTitleKey'), ['', 'name']);
});

test('somebody who may not define types can look and not change', async () => {
  api(() => definition);
  await open({}, { canDefine: false });
  assert.equal(named('Checkbox', 'contentType.hasPages').disabled, true);
  assert.equal(one('Page').primaryAction.disabled, true);
});

test('moving an address says what happens to the old one, and lets it be declined', async () => {
  const settings = { ...NEW_CONTENT_TYPE, hasPages: true, address: 'recipes' };
  api(() => ({ ...definition, settings }));
  await open({ settings });
  const redirect = () => all('Checkbox', (props) => props.label === 'contentType.address.redirect')[0];
  assert.equal(redirect(), undefined);
  await act(() => named('TextField', 'contentType.address').onChange('dishes'));
  assert.equal(redirect().checked, true);
  await save();
  assert.deepEqual([sent().settings, sent().createRedirects], [{ address: 'dishes' }, true]);
  // Saved: the next move is asked about afresh.
  await act(() => named('TextField', 'contentType.address').onChange('meals'));
  assert.equal(redirect().checked, true);
  await act(() => redirect().onChange(false));
  await save();
  assert.equal(sent().createRedirects, false);
  // Nobody could open them, so there is nothing to redirect.
  await act(() => named('Checkbox', 'contentType.hasPages').onChange(false));
  assert.equal(redirect(), undefined);
});
