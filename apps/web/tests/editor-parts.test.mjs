/**
 * Web · tests/editor-parts.test.mjs
 * The small controls of the editors: the date, the eye, the picture, the
 * excerpt, a blog's comments, a menu's handle and the lines of an entry.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { definition, entry, props as entryProps } from './entry-form.mjs';
import { act, all, api, asked, called, element, given, mount, navigations, one, source } from './mount.mjs';

const { BlogPostEditor } = source('components/BlogPostEditor.tsx');
const { BlogDetail } = source('components/BlogDetail.tsx');
const { MenuEditor } = source('components/MenuEditor.tsx');
const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');
const { StoreIdentity } = source('components/StoreIdentity.tsx');

const seo = { title: null, description: null, canonicalUrl: null, noIndex: false, noFollow: false };
const post = {
  id: 'r1', version: 1, title: 'A letter', handle: 'a-letter', body: '', excerpt: '<p>In short</p>', status: 'published',
  publishedAt: '2020-01-01T00:00:00.000Z', templateSuffix: null, tags: [], image: null, blogId: 'b1', authorUserId: null,
  authorName: null, commentPolicy: 'disabled', seo,
};
const may = { manage: true, publish: true, upload: true };
const saves = ({ method, body }) => (method === 'GET' ? [] : { ...post, ...body, version: 2 });

let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; });

const postWith = (more = {}) => element(BlogPostEditor, {
  handle: 'shop', post, seo, blogs: [{ id: 'b1', title: 'News', handle: 'news' }], authors: [], tags: [], templates: [], revisions: [],
  clock: { timeZone: 'America/New_York', locale: 'en' }, rights: may, ...more,
});
const show = async (screen) => { leave = await mount(screen); };
const button = (words) => one('Button', called(words));
const press = (words) => act(() => button(words).onClick());
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const writes = () => asked.filter(({ method }) => method !== 'GET');
const radio = (value) => given((props) => props.type === 'radio' && props.value === value);

test('the excerpt is read until its pencil is pressed, and then written', async () => {
  api(saves);
  await show(postWith());
  const field = () => all('RichTextEditor', ({ label }) => label === 'article.field.excerpt');
  assert.equal(field().length, 0);
  assert.equal(one('RichTextView').html, '<p>In short</p>');
  await press('cms.excerpt.edit');
  await act(() => field()[0].onChange('<p>Shorter</p>'));
  await save();
  assert.deepEqual(writes()[0].body, { version: 1, excerpt: '<p>Shorter</p>' });
});

test('a post without a date is asked for one beside the heading; a dated one is changed under its answer', async () => {
  api(saves);
  await show(postWith({ post: { ...post, status: 'draft', publishedAt: null } }));
  assert.equal(all('Button', called('cms.schedule.edit')).length, 0);
  await press('cms.schedule.set');
  assert.equal(one('Modal', ({ open, title }) => open !== false && title === 'cms.schedule.set').title, 'cms.schedule.set');
  await leave();

  await show(postWith());
  assert.equal(all('Button', called('cms.schedule.set')).length, 0);
  assert.equal(radio('visible').checked, true);
  await act(() => radio('hidden').onChange());
  assert.deepEqual([radio('visible').checked, radio('hidden').checked], [false, true]);
  await save();
  assert.equal(writes()[0].body.status, 'draft');
});

test('the eye opens the public address, else the saved version, and a new post has nothing to look at', async () => {
  const eye = (label) => one('Button', (props) => props.icon === 'view' && props.accessibilityLabel === label);
  await show(postWith({ post: { ...post, previewUrl: 'https://shop.test/blogs/news/a-letter' } }));
  assert.deepEqual([eye('cms.view').url, eye('cms.view').external], ['https://shop.test/blogs/news/a-letter', true]);
  await leave();
  await show(postWith({ post: { ...post, status: 'draft', publishedAt: null } }));
  assert.match(eye('cms.preview').url, /\/r1\/preview$/);
  await leave();
  await show(postWith({ post: null }));
  assert.equal(eye('cms.preview').disabled, true);
});

test('a dropped picture goes to the library and then onto the post', async (t) => {
  const sent = [];
  globalThis.XMLHttpRequest = class {
    upload = {};
    abort() {}
    open(_method, path) { sent.push(path); }
    setRequestHeader() {}
    send() {
      this.responseText = JSON.stringify({ data: { id: 'f1', url: '/files/f1', alt: '', mimeType: 'image/png' }, errors: [] });
      queueMicrotask(() => this.onload());
    }
  };
  t.after(() => { delete globalThis.XMLHttpRequest; });
  const drop = (name, type) => act(() => given((props) => props.onDrop).onDrop({
    preventDefault() {}, dataTransfer: { types: ['Files'], files: [new File(['1'], name, { type })] },
  }));
  api(saves);
  await show(postWith());
  await drop('notes.pdf', 'application/pdf');
  assert.deepEqual(sent, []);
  assert.ok(all('Text').some(({ children }) => children === 'cms.image.notPicture'));
  await drop('one.png', 'image/png');
  assert.match(sent[0], /^\/uploads\/shop\?name=one\.png/);
  await act(() => one('TextField', ({ label }) => label === 'cms.image.alt').onChange('A loaf'));
  await save();
  assert.deepEqual(writes()[0].body.image, { fileId: 'f1', alt: 'A loaf' });
});

test('whoever may not upload is not told to drop a file, and may still choose one', async () => {
  await show(postWith({ rights: { manage: true, publish: true } }));
  assert.equal(given((props) => props.onDrop), undefined);
  assert.ok(!all('Text').some(({ children }) => children === 'cms.image.drop'));
  assert.ok(!button('cms.image.add').disabled);
});

test('the search listing names the store and its address, and the path alone where neither is known', async () => {
  const line = () => given((props) => props.className === 'df-found__address').children;
  await show(element(StoreIdentity, { name: 'The Shop', address: 'shop.test' }, postWith()));
  assert.equal(given((props) => props.className === 'df-found__site').children, 'The Shop');
  assert.equal(line(), 'shop.test › blogs › news › a-letter');
  await leave();
  await show(postWith());
  assert.equal(line(), 'blogs › news › a-letter');
});

test('a blog says who may comment as one of three answers, and can be looked at under its new handle', async () => {
  const blog = { id: 'b1', version: 1, title: 'News', handle: 'news', commentPolicy: 'disabled', templateSuffix: null, seo };
  api(({ method, body }) => (method === 'GET' ? [] : { ...blog, ...body, version: 2 }));
  const screen = (more) => element(BlogDetail, { handle: 'shop', blog: { ...blog, previewUrl: 'https://shop.test/blogs/news' }, seo, templates: [], rights: may, ...more });
  await show(screen({}));
  assert.equal(one('Page').secondaryActions[0].url, 'https://shop.test/blogs/news');
  await act(() => radio('moderated').onChange());
  await press('cms.listing.edit');
  await act(() => one('TextField', ({ label }) => label === 'page.field.handle').onChange('stories'));
  await save();
  assert.equal(writes()[0].body.commentPolicy, 'moderated');
  assert.equal(one('Page').secondaryActions[0].url, 'https://shop.test/blogs/stories');
  await leave();
  await show(screen({ rights: { manage: false, publish: false } }));
  assert.equal(radio('open').disabled, true);
});

test('the handle of a menu is a line with a pencil, and a new menu can be left at once', async () => {
  const field = () => all('TextField', ({ label }) => label === 'menus.column.handle');
  const menu = { id: 'm1', version: 1, title: 'Footer', handle: 'footer', items: [], isDefault: false };
  api(({ method, body }) => (method === 'GET' ? menu : { ...menu, ...body, version: 2 }));
  await show(element(MenuEditor, { handle: 'shop', menu, canManage: true }));
  assert.equal(field().length, 0);
  assert.ok(all('Text').some(({ children }) => children === 'menu.handle.line {"handle":"footer"}'));
  await press('menu.handle.change');
  await act(() => field()[0].onChange('foot'));
  await save();
  assert.equal(writes()[0].body.handle, 'foot');
  await leave();
  for (const kept of [{ canManage: false }, { menu: { ...menu, isDefault: true } }]) {
    await show(element(MenuEditor, { handle: 'shop', menu, canManage: true, ...kept }));
    assert.equal(all('Button', called('menu.handle.change')).length, 0);
    await leave();
  }
  await show(element(MenuEditor, { handle: 'shop', menu: null, canManage: true }));
  navigations.length = 0;
  assert.equal(one('ContextualSaveBar').discardAction.atOnce, true, 'nothing to ask about');
  await act(() => one('ContextualSaveBar').discardAction.onAction());
  assert.deepEqual(navigations, ['push /store/shop/content/menus']);
});

test('a field of an entry is a line that opens its own input; yes or no is answered in the line', async () => {
  const fields = [...definition.fields, { key: 'here', name: 'Here', type: 'boolean', required: false, description: null }];
  const values = { name: 'Ann', here: true };
  api(({ method, body }) => (method === 'GET' ? [] : { ...entry, ...body, version: 4 }));
  await show(element(MetaobjectEntryForm, { ...entryProps, definition: { ...definition, fields }, entry: { ...entry, values } }));
  const line = (label) => given((props) => props['aria-label'] === label);
  const hidden = () => given((props) => props.hidden !== undefined && props.children?.props?.field?.key === 'name').hidden;
  assert.equal(line('Bio: entryEditor.field.add').className, 'df-pill df-pill--empty');
  assert.equal(hidden(), true);
  await act(() => line('field.required {"label":"Name"}: Ann').onClick());
  assert.equal(hidden(), false);
  await act(() => given((props) => props.children === 'customField.no').onClick());
  await act(() => one('TextField', ({ label }) => /Name/.test(label)).onChange('Anna'));
  assert.equal(hidden(), false, 'it stays open while it is written in');
  await save();
  assert.equal(hidden(), true);
  assert.deepEqual(writes()[0].body.values, { name: 'Anna', here: false });
  await leave();
  await show(element(MetaobjectEntryForm, { ...entryProps, entry: { ...entry, values }, rights: { manage: false, publish: false } }));
  assert.equal(line('Bio: entryEditor.field.add'), undefined, 'a reader is not told to add');
  assert.ok(all('Text').some(({ children }) => children === 'customField.unset'));
});
