/**
 * Web · tests/entry-editor.test.mjs
 * What an entry's editor sends, and what stays when something is refused.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { choose, definition, entry, props } from './entry-form.mjs';
import { act, all, api, asked, called, element, given, mount, navigations, one, refuse, source } from './mount.mjs';

const { MetaobjectEntryForm } = source('components/MetaobjectEntryForm.tsx');

let leave = async () => {};
afterEach(() => leave());

const open = async (more = {}) => {
  leave = await mount(element(MetaobjectEntryForm, { ...props, ...more }));
};
const name = () => one('TextField', ({ label }) => /Name/.test(label));
const bio = () => one('RichTextEditor', ({ label }) => label === 'Bio');
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const press = (words) => act(() => all('Button', called(words))[0].onClick());
const writes = () => asked.filter(({ method }) => method !== 'GET');
const saves = ({ method, body }) => (method === 'GET' ? [] : { ...entry, ...body, version: 4 });
const bar = () => all('ContextualSaveBar').length;

test('only what changed is sent, and an untouched visibility is not', async () => {
  api(saves);
  await open();
  await act(() => name().onChange('Anna'));
  await save();
  assert.deepEqual(writes(), [
    { method: 'PATCH', path: '/content/metaobjects/e', body: { version: 3, values: { bio: '<p>Bakes &amp; writes</p>', name: 'Anna' } } },
  ]);
  assert.equal(bar(), 0);
});

test('a date is read on the clock of the store', async () => {
  api(saves);
  await open();
  await press('cms.schedule.set');
  await act(() => one('TextField', ({ label }) => label === 'cms.schedule.field').onChange('2099-07-01T09:00'));
  await act(() => one('Modal', ({ title }) => title === 'cms.schedule.set').primaryAction.onAction());
  await save();
  assert.deepEqual(writes()[0].body, { version: 3, status: 'published', publishedAt: '2099-07-01T13:00:00.000Z' });
});

test('a new entry says which type it is of and opens at its own address', async () => {
  api(({ path }) => (path === '/auth/session' ? null : { ...entry, id: 'new' }));
  await open({ entry: undefined });
  assert.deepEqual([one('Page').secondaryActions, one('Page').moreActions], [[], []]);
  await act(() => name().onChange('Ann'));
  await save();
  assert.deepEqual(writes()[0].body, { definitionId: 'd', values: { name: 'Ann' }, status: 'published' });
  assert.deepEqual(navigations, ['replace /store/shop/content/metaobjects/entries/person/new']);
});

test('a new entry starts active for whoever may publish and as a draft for an author, and says which', async () => {
  const status = () => one('Select', ({ label }) => label === 'metaobject.status.title');
  for (const [publish, starts, body] of [[true, 'published', 'published'], [false, 'draft', 'draft']]) {
    api(({ path }) => (path === '/auth/session' ? null : { ...entry, id: 'new' }));
    await open({ entry: undefined, rights: { manage: true, publish } });
    assert.deepEqual([status().value, status().disabled], [starts, !publish]);
    assert.equal(bar(), 0, 'nothing is unsaved yet');
    await act(() => name().onChange('Ann'));
    await save();
    assert.equal(writes()[0].body.status, body);
    await leave();
  }
});

test('the status says who will see an active entry, and a date makes it scheduled', async () => {
  const status = () => one('Select', ({ label }) => label === 'metaobject.status.title');
  const offered = () => status().options.map(({ value }) => value);
  for (const [settings, reach] of [[{}, 'pages'], [{ hasPages: false }, 'themes'], [{ onStorefront: false }, 'private']]) {
    await open({ definition: { ...definition, settings: { ...definition.settings, ...settings } } });
    assert.equal(status().helpText, `metaobject.status.reach.${reach}`);
    await leave();
  }
  api(saves);
  await open({ entry: { ...entry, status: 'published', publishedAt: '2099-07-01T13:00:00.000Z' } });
  assert.deepEqual([status().value, offered()], ['scheduled', ['published', 'draft', 'scheduled']]);
  await act(() => choose('published'));
  assert.deepEqual(offered(), ['published', 'draft']);
  await save();
  assert.deepEqual(writes()[0].body, { version: 3, status: 'published', publishedAt: null });
});

test('a refused value is said beside its field, and every other keeps its words', async () => {
  api(() => { throw refuse(422, { code: 'validation_failed', reason: 'content.error.valueRequired', params: { field: 'Bio' }, source: { pointer: 'values.bio' }, pointer: 'values.bio' }); });
  await open();
  await act(() => name().onChange('Anna'));
  await save();
  assert.equal(bio().error, 'content.error.valueRequired {"field":"Bio"}');
  assert.equal(name().error, undefined);
  assert.equal(name().value, 'Anna');
  assert.equal(bar(), 1);
});

test('somebody else saved first: it says so, offers Reload and keeps the words', async () => {
  api(() => { throw refuse(409, { code: 'conflict', reason: 'state.staleWrite' }); });
  await open();
  await act(() => name().onChange('Anna'));
  await save();
  assert.ok(all('Banner', ({ title }) => title === 'cms.conflict.title').length === 1);
  assert.equal(name().value, 'Anna');
  assert.ok(all('Button', ({ children }) => children === 'page.reload').length === 1);
});

test('the address of a live entry is moved with a choice about the redirect', async () => {
  api(saves);
  await open({ entry: { ...entry, status: 'published', publishedAt: '2020-01-01T00:00:00.000Z' }, previewUrl: 'https://shop.test/pages/people/ann' });
  assert.equal(one('Page').secondaryActions[0].url, 'https://shop.test/pages/people/ann');
  await press('cms.listing.edit');
  await act(() => one('TextField', ({ label }) => label === 'page.field.handle').onChange('anna'));
  await act(() => one('Checkbox', ({ label }) => /cms.redirect.one/.test(label)).onChange(false));
  await save();
  assert.deepEqual(writes()[0].body, { version: 3, handle: 'anna', createRedirect: false });
});

test('an old address too long for a redirect is said to stop working, and no choice is offered', async () => {
  await open({ entry: { ...entry, handle: 'a'.repeat(250), status: 'published', publishedAt: '2020-01-01T00:00:00.000Z' } });
  await press('cms.listing.edit');
  await act(() => one('TextField', ({ label }) => label === 'page.field.handle').onChange('ann'));
  assert.equal(all('Checkbox', ({ label }) => /cms.redirect.one/.test(label)).length, 0);
  assert.ok(all('Text').some(({ children }) => children === 'cms.redirect.tooLong {"max":255}'));
});

test('the search preview reads from the fields the type names', async () => {
  await open();
  const line = (part) => given((props) => props.className === `df-found__${part}`).children;
  assert.deepEqual([line('address'), line('title')], ['pages › people › ann', 'Ann']);
  assert.ok(all('Text').some(({ children }) => children === 'Bakes & writes'));
});

test('a type without pages has a handle, and no listing, template or preview', async () => {
  api(saves);
  await open({ definition: { ...definition, settings: { ...definition.settings, hasPages: false } } });
  assert.ok(!all('Text').some(({ children }) => children === 'page.seo.title'));
  assert.deepEqual(all('Select').map(({ label }) => label), ['metaobject.status.title']);
  assert.deepEqual(one('Page').secondaryActions.map(({ content }) => content), ['page.duplicate']);
  assert.deepEqual(one('Page').moreActions.map(({ content }) => content), ['metaobject.entry.delete']);
  await act(() => one('TextField', ({ label }) => label === 'article.field.handle').onChange('new name'));
  await save();
  assert.deepEqual(writes()[0].body, { version: 3, handle: 'new-name' });
});

test('a restore shows what came back, and names the fields that did not', async () => {
  const version = { id: 'v1', entryId: 'e', entryVersion: 1, displayName: 'Old', values: { name: 'Old', bio: null }, authorName: 'Ann', reason: 'saved', restoredFromVersion: null, createdAt: '2027-01-01T00:00:00.000Z' };
  const { entryVersion } = source('lib/entry-versions.ts');
  api(({ path, method }) => {
    if (method === 'POST') return { ...entry, values: { name: 'Old' }, version: 4, fieldsKept: ['Bio'] };
    return /revisions$/.test(path) ? [version] : { entries: [], files: [] };
  });
  await open({ revisions: [entryVersion(version)] });
  await press('page.versions.restore');
  assert.equal(writes()[0].path, '/content/metaobjects/e/revisions/v1/restore');
  assert.equal(name().value, 'Old');
  assert.ok(all('Text').some(({ children }) => children === 'customField.kept.body {"fields":"Bio"}'));
  assert.ok(all('Badge').some(({ children }) => children === 'page.versions.current'));
  assert.equal(bar(), 0);
});

test('a copy is named in the language of whoever asks for it', async () => {
  api(() => ({ ...entry, id: 'e2' }));
  await open();
  await act(() => one('Page').secondaryActions.find(({ content }) => content === 'page.duplicate').onAction());
  assert.deepEqual(writes()[0].body, { name: 'entryEditor.copy {"name":"Ann"}' });
  assert.deepEqual(navigations, ['push /store/shop/content/metaobjects/entries/person/e2']);
});

test('each field is translated as what it is, and only what was typed is sent', async () => {
  const words = {
    locale: 'fr', locales: ['en', 'fr'], translatable: ['fr'],
    entries: [
      { field: 'handle', source: 'ann', value: '', outdated: false },
      { field: 'values.name', source: 'Ann', value: 'Anne', outdated: true },
      { field: 'values.bio', source: '<p>Bakes &amp; writes</p>', value: '', outdated: false, revision: 'r0' },
    ],
  };
  api(() => words);
  await open({ translations: words });
  const shown = one('TranslationsPanel').entries;
  assert.deepEqual(shown.map(({ label }) => label), ['article.field.handle', 'Name', 'Bio']);
  assert.deepEqual(shown.map(({ input }) => Boolean(input)), [false, false, true]);
  assert.deepEqual([shown[2].source, shown[2].rich], ['<p>Bakes &amp; writes</p>', true]);
  await act(() => shown[2].input.props.onChange('<p>Pain</p>'));
  await press('product.translations.save');
  assert.deepEqual(writes().map(({ path, body }) => [path, body]), [
    ['/content/metaobjects/e/translations', { locale: 'fr', values: { 'values.bio': '<p>Pain</p>' }, revisions: { 'values.bio': 'r0' } }],
  ]);
});

test('versions are matched whatever order a database keeps the parts of a value in', () => {
  const { sameValues } = source('lib/custom-field-form.ts');
  assert.ok(sameValues({ r: { value: 4, scale_max: 5 }, l: ['b', 'a'] }, { l: ['b', 'a'], r: { scale_max: 5, value: 4 } }));
  assert.ok(!sameValues({ l: ['a', 'b'] }, { l: ['b', 'a'] }));
});
