/**
 * Web · tests/custom-data-head.test.mjs
 * What the settings page of custom fields is called, and where its arrow leads;
 * and what a finished change to several entries says.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, source, toasts } from './mount.mjs';

const { customDataHead } = source('components/CustomDataSettings.tsx');
const { useBulkEdit } = source('components/content/use-bulk-edit.tsx');

let leave = async () => {};
afterEach(() => leave());

const head = (view) => customDataHead((key) => key, 'shop', { view, fields: [{ id: 'f1', name: 'Mood' }] });
const LIST = '/store/shop/settings/custom_data/article/metafields';

test('a list of fields, a field and a new one each carry their own name', () => {
  assert.equal(head(null), null);
  const list = head({ owner: 'article', field: null });
  assert.deepEqual([list.title, list.parent.href], ['customField.fields.article', '/store/shop/settings/custom_data']);
  for (const [field, title] of [['f1', 'Mood'], ['create', 'customField.addDefinition']]) {
    assert.deepEqual(head({ owner: 'article', field }), { title, parent: { title: 'customField.fields.article', href: LIST } });
  }
});

test('a change to every entry is said briefly, one that was refused stays', async () => {
  let failed = [];
  api(() => ({ succeeded: [{ id: 'a' }], failed }));
  let bulk;
  const Uses = () => {
    bulk = useBulkEdit({
      kind: 'entry', handle: 'shop', rows: [{ id: 'a', version: 1 }, { id: 'b', version: 1 }], fields: [],
      rights: { manage: true, publish: true }, nameOf: ({ id }) => id,
    });
    return bulk.note;
  };
  leave = await mount(element(Uses));
  await act(() => bulk.publish[0].onAction(['a']));
  assert.match(toasts.at(-1), /^cms\.bulk\.done/);
  assert.equal(all('Banner').length, 0);
  failed = [{ id: 'b', message: 'No' }];
  await act(() => bulk.publish[0].onAction(['a', 'b']));
  assert.equal(all('Banner')[0].tone, 'warning');
});
