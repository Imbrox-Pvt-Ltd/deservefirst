/**
 * Web · tests/custom-fields.test.mjs
 * The store's own fields in an editor: sent with the one Save, and only when changed.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, refuse, source, window } from './mount.mjs';

const { fieldForm, fieldsPatch, withField } = source('lib/custom-field-form.ts');
const { customDataView } = source('lib/custom-data-paths.ts');

const seo = { title: null, description: null, canonicalUrl: null, noIndex: false, noFollow: false };
const fields = { 'custom.minutes': 12, 'custom.authors': ['ann'] };
const record = {
  id: 'r1', version: 1, title: 'Before', body: '<p>before</p>', handle: 'before', status: 'draft',
  excerpt: null, publishedAt: null, scheduledAt: null, templateSuffix: null, tags: [], image: null,
  blogId: 'b1', authorUserId: null, authorName: null, commentPolicy: 'disabled', seo, fields,
};
const definition = (key, type, more = {}) => ({
  id: key, owner: 'article', namespace: 'custom', key, name: key, description: null, type,
  contentTypeId: null, onStorefront: true, version: 1, ...more,
});
const data = {
  definitions: [
    definition('minutes', 'integer'),
    definition('note', 'single_line_text', { onStorefront: false, description: 'For us.' }),
    definition('featured', 'boolean'),
    definition('authors', 'list.metaobject_reference', { contentTypeId: 'people' }),
  ],
  values: fields,
  entries: [{ id: 'ann', name: 'Ann', status: 'published' }],
  files: [],
};
const common = {
  handle: 'shop', seo, templates: [], revisions: [], rights: { manage: true, publish: true },
  clock: { timeZone: 'UTC', locale: 'en' }, fields: data,
};
const screens = {
  post: () => element(source('components/BlogPostEditor.tsx').BlogPostEditor, { ...common, post: record, blogs: [], authors: [], tags: [] }),
  page: () => element(source('components/PageEditor.tsx').PageEditor, { ...common, page: record, history: [] }),
  blog: () => element(source('components/BlogDetail.tsx').BlogDetail, { ...common, blog: record }),
};

const field = (label) => one('TextField', (props) => props.label === label);
const button = (label) => one('Button', (props) => props.accessibilityLabel === label);
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const saves = () => asked.filter(({ method, path }) => method === 'PATCH' && !path.endsWith('/seo'));
const answer = ({ method, path, body }) => {
  if (method === 'PATCH') return { ...record, ...body, fields: { ...fields, ...body.fields }, version: body.version + 1 };
  if (path.includes('/choices')) return [{ id: 'ann', name: 'Ann', status: 'published' }, { id: 'bob', name: 'Bob', status: 'draft' }];
  return [];
};

let leave = async () => {};
afterEach(() => leave());

for (const [kind, screen] of Object.entries(screens)) {
  test(`${kind}: only the fields that changed are sent, with the record's own version`, async () => {
    api(answer);
    leave = await mount(screen());
    assert.equal(all('ContextualSaveBar').length, 0, 'nothing is unsaved yet');
    await act(() => field('minutes').onChange('15'));
    await act(() => field('note').onChange('Check the date'));
    await save();
    assert.deepEqual(saves().map(({ body }) => body), [
      { version: 1, fields: { 'custom.minutes': '15', 'custom.note': 'Check the date' } },
    ]);
    assert.equal(all('ContextualSaveBar').length, 0);
  });

  test(`${kind}: a refusal is said at its own field, and the typing stays`, async () => {
    api(() => { throw refuse(422, { code: 'validation_failed', reason: 'content.error.wholeNumber', pointer: 'fields.custom.minutes', params: { field: 'minutes' } }); });
    leave = await mount(screen());
    await act(() => field('minutes').onChange('1.5'));
    await save();
    assert.equal(field('minutes').value, '1.5');
    assert.match(String(field('minutes').error), /content\.error\.wholeNumber/);
    assert.equal(field('note').error, undefined);
  });
}

test('a private field says so', async () => {
  api(answer);
  leave = await mount(screens.post());
  assert.equal(field('minutes').helpText, '');
  assert.equal(field('note').helpText, 'For us. customField.seen.private');
});

for (const [kind, screen] of Object.entries(screens)) {
  test(`${kind}: whoever may define fields is shown where, also while there are none`, async () => {
    api(answer);
    const none = { ...data, definitions: [] };
    const add = () => all('Button', ({ children }) => children === 'customField.addDefinition').map(({ url }) => url);
    const draw = (rights, fields) => {
      const drawn = screen();
      return element(drawn.type, { ...drawn.props, fields, rights: { manage: true, publish: true, ...rights } });
    };
    for (const fields of [none, data]) {
      leave = await mount(draw({ define: true }, fields));
      assert.deepEqual(add(), [`/store/shop/settings/custom_data/${kind === 'post' ? 'article' : kind}/metafields/create`]);
      await leave();
      leave = await mount(draw({}, fields));
      assert.deepEqual(add(), []);
      assert.equal(all('Text', ({ children }) => children === 'customField.title').length, fields === none ? 0 : 1);
      await leave();
    }
  });
}

test('an entry can be made while one is chosen, and is there on the way back', async () => {
  let made = [];
  api((call) => (call.path.includes('/choices') ? made : answer(call)));
  leave = await mount(screens.post());
  await act(() => button('authors: customField.add.entry').onClick());
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  const add = one('Link', ({ children }) => children === 'customField.picker.add');
  assert.deepEqual([add.url, add.external], ['/store/shop/content/metaobjects/people/entries/new', true]);
  made = [{ id: 'cid', name: 'Cid', status: 'draft' }];
  await act(() => window.emit('focus'));
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  assert.equal(button('customField.picker.choose {"name":"Cid"}').disabled, false);
});

test('entries are added to a list, put in order and taken out', async () => {
  api(answer);
  leave = await mount(screens.post());
  await act(() => button('authors: customField.add.entry').onClick());
  await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
  assert.equal(button('customField.picker.choose {"name":"Ann"}').disabled, true);
  await act(() => button('customField.picker.choose {"name":"Bob"}').onClick());
  await act(() => button('customField.entry.up {"name":"Bob"}').onClick());
  await save();
  assert.deepEqual(saves()[0].body.fields, { 'custom.authors': ['bob', 'ann'] });
});

test('somebody who may only read cannot change a field', async () => {
  api(answer);
  leave = await mount(element(source('components/BlogPostEditor.tsx').BlogPostEditor, {
    ...common, post: record, blogs: [], authors: [], tags: [], rights: { manage: false, publish: false },
  }));
  assert.equal(field('minutes').disabled, true);
  assert.equal(button('authors: customField.add.entry').disabled, true);
});

test('fields that could not be read are said to be missing, and a save leaves them alone', async () => {
  api(answer);
  leave = await mount(element(source('components/PageEditor.tsx').PageEditor, { ...common, page: record, history: [], fields: null }));
  assert.ok(all('Text').some(({ children }) => children === 'part.unread'));
  await act(() => one('TextField', (props) => props.label.endsWith('field.title')).onChange('After'));
  await save();
  assert.deepEqual(saves()[0].body, { version: 1, title: 'After' });
});

test('emptying a field clears it, and filling it again the same way is no change', () => {
  const base = fieldForm({ 'custom.b': 'x', 'custom.a': 3, 'custom.c': '' });
  assert.deepEqual(fieldsPatch(base, withField(base, 'custom.b', '')), { fields: { 'custom.b': null } });
  const again = withField(withField(base, 'custom.a', ''), 'custom.a', '3');
  assert.equal(JSON.stringify(again), JSON.stringify(base));
  assert.deepEqual(fieldsPatch(base, again), {});
});

test('an address names a screen, or nothing', () => {
  assert.equal(customDataView([]), null);
  assert.deepEqual(customDataView(['page', 'metafields']), { owner: 'page', field: null });
  assert.deepEqual(customDataView(['page', 'metafields', 'create']), { owner: 'page', field: 'create' });
  for (const wrong of [['page'], ['product', 'metafields'], ['page', 'metafields', 'a', 'b']]) {
    assert.equal(customDataView(wrong), undefined);
  }
});
