/**
 * Web · tests/unread-parts.test.mjs
 * A part of a screen that nobody answered for: said, never drawn empty, never
 * saved over what is stored, and never the end of text kept on this device.
 *
 * Through the real routes: what they pass on after a failed read is the point.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { definition, entry } from './entry-form.mjs';
import { act, all, api, asked, element, mount, one, refuse, source, text, tooMany } from './mount.mjs';

const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');

const listing = {
  title: 'Stored title', description: 'Stored description', canonicalUrl: 'https://a.example/x', noIndex: true, noFollow: true,
};
const own = { 'custom.note': 'Stored note' };
const record = {
  id: 'r1', version: 1, title: 'Before', body: '<p>before</p>', handle: 'before', status: 'draft', excerpt: null,
  publishedAt: null, scheduledAt: null, templateSuffix: 'wide', tags: ['kept'], image: null, blogId: 'b1',
  authorUserId: null, authorName: null, commentPolicy: 'disabled', fields: own,
  seo: { title: listing.title, description: listing.description },
};
const definitions = [{
  id: 'n', owner: 'article', namespace: 'custom', key: 'note', name: 'note', description: null, type: 'single_line_text',
  contentTypeId: null, onStorefront: true, version: 1,
}];
const session = {
  userId: 'ann', storeId: 's1', locale: 'en',
  permissions: ['content.read', 'content.manage', 'content.publish', 'store.settings.read'],
  stores: [{ id: 's1', handle: 'shop', name: 'Shop', timeZone: 'UTC', status: 'active' }],
};

const kinds = {
  post: { route: 'content/articles/[id]', path: '/content/blog_posts/r1', keep: 'post:r1' },
  page: { route: 'pages/[id]', path: '/content/pages/r1', keep: 'page:r1' },
  blog: { route: 'content/blogs/[id]', path: '/content/blogs/r1', keep: 'blog:r1' },
  entry: { route: 'content/metaobjects/[id]/entries/[entryId]', path: '/content/metaobjects/e', keep: 'entry:e' },
};
const EDITORS = ['post', 'page', 'blog', 'entry'];

/** The API, and which paths it is too busy for. */
let busy;
let how;
function answer({ method, path: whole, body }) {
  const path = whole.split('?')[0];
  if (method !== 'GET') {
    if (path.endsWith('/seo')) return body;
    if (path === '/content/metaobjects/e') return { ...entry, ...body, version: 4 };
    return { ...record, ...body, fields: { ...own, ...body.fields }, version: 2 };
  }
  if (path === '/auth/session') return session;
  if (busy.some((part) => path.endsWith(part))) throw how();
  if (path.endsWith('/translations')) {
    return {
      locale: 'fr', locales: ['en', 'fr'], translatable: ['fr'],
      entries: [{ field: 'title', source: 'Before', value: 'Avant', outdated: false, revision: 'r1' }],
    };
  }
  if (path.endsWith('/seo')) return listing;
  if (path.endsWith('/history')) return [{ id: 'h', message: 'Changed', at: '2026-01-01T00:00:00Z', changes: [] }];
  if (path.includes('/custom-fields/')) return { definitions, values: own, entries: [], files: [] };
  if (path === '/content/metaobjects/e/detail') return { definition, entry, entries: [], files: [], previewUrl: null };
  if (path.endsWith('/detail') || path === '/content/blogs/r1') return record;
  if (path === '/storefront/editor/templates') return { suffixes: ['wide'] };
  return [];
}

let leave = async () => {};
let here;
beforeEach(() => {
  here = device();
  busy = [];
  how = tooMany;
  api(answer);
});
afterEach(() => leave());

const show = async (screen) => {
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' }, screen)));
  await act(() => {});
};
const open = async (kind) => {
  const Page = source(`app/store/[handle]/${kinds[kind].route}/page.tsx`).default;
  await show(await Page({ params: Promise.resolve({ handle: 'shop', id: kind === 'entry' ? 'd' : 'r1', entryId: 'e' }) }));
};
const title = () => one('TextField', ({ label }) => label.endsWith('field.title') || /Name/.test(label));
const type = (value) => act(() => title().onChange(value));
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const again = () => act(() => all('Button', ({ children }) => children === 'platform.retry').at(-1).onClick());
const button = (words) => one('Button', (props) => props.children === words);
const edit = () => act(() => button('cms.listing.edit').onClick());
const writes = () => asked.filter(({ method }) => method !== 'GET');

for (const kind of EDITORS) {
  test(`${kind}: search fields that could not be read are not shown, not sent, and stay as stored`, async () => {
    busy = ['/seo'];
    await open(kind);
    assert.match(text(), /page\.seo\.title.*part\.unread/s);
    assert.equal(all('Button', ({ children }) => children === 'cms.listing.edit').length, 0);
    await type('Typed');
    await save();
    assert.equal(writes().length, 1);
    assert.equal(writes().some(({ path }) => path.endsWith('/seo')), false);
    assert.equal('seo' in writes()[0].body, false, JSON.stringify(writes()[0].body));

    // Once it is read, the one field that was changed goes alone.
    busy = [];
    asked.length = 0;
    await again();
    assert.doesNotMatch(text(), /part\.unread/);
    await edit();
    const described = one('TextField', ({ value }) => value === listing.description);
    assert.equal(all('ContextualSaveBar').length, 0, 'reading it is not a change');
    await act(() => described.onChange('New description'));
    await save();
    const sent = writes().map(({ path, body }) => (path.endsWith('/seo') ? body : body.seo)).filter(Boolean);
    assert.deepEqual(sent, [{ description: 'New description' }]);
  });

  test(`${kind}: translations that could not be read are said to be, and text kept for them is named, then offered`, async () => {
    await open(kind);
    await act(() => one('TranslationsPanel').onChange('title', 'Tapé'));
    await here.crash(leave);
    busy = ['/translations'];
    await open(kind);
    assert.equal(all('TranslationsPanel').length, 0);
    assert.match(text(), /product\.translations\.title.*part\.unread/s);
    assert.equal(all('Banner', (props) => props.title.startsWith('part.unread.kept.title')).length, 1);
    assert.equal(here.drafts(), 1);

    // Still busy: said, and nothing is lost by asking.
    await again();
    assert.match(text(), /error\.rateLimited/);
    busy = [];
    await again();
    assert.equal(one('TranslationsPanel').entries[0].value, 'Avant');
    await act(() => button('unsaved.device.restore').onClick());
    assert.equal(one('TranslationsPanel').entries[0].value, 'Tapé');
    assert.equal(writes().length, 0);
  });

  test(`${kind}: a refusal is an answer, and the translations stay away as before`, async () => {
    busy = ['/translations'];
    how = () => refuse(403);
    await open(kind);
    assert.equal(all('TranslationsPanel').length, 0);
    assert.doesNotMatch(text(), /part\.unread/);
  });
}

for (const kind of EDITORS) {
  test(`${kind}: text kept for the form waits while a part of it is unknown, and is not deleted`, async () => {
    await open(kind);
    await edit();
    await act(() => one('TextField', ({ value }) => value === listing.title).onChange(''));
    await here.crash(leave);
    assert.equal(here.drafts(), 1);
    busy = ['/seo'];
    await open(kind);
    assert.equal(all('Button', ({ children }) => children === 'unsaved.device.restore').length, 0);
    assert.equal(all('Banner', (props) => props.title.startsWith('part.unread.kept.title')).length, 1);
    assert.equal(here.drafts(), 1);
    busy = [];
    await again();
    await act(() => button('unsaved.device.restore').onClick());
    await edit();
    assert.equal(all('TextField', ({ value }) => value === listing.title).length, 0);
    assert.equal(one('TextField', ({ value }) => value === listing.description).value, listing.description);
  });

  if (kind === 'blog') continue;
  test(`${kind}: versions that could not be read are not "none yet"`, async () => {
    busy = ['/revisions', '/history'];
    await open(kind);
    assert.doesNotMatch(text(), /page\.versions\.empty|page\.history\.empty/);
    assert.match(text(), /page\.versions\.title.*part\.unread/s);
    if (kind === 'page') assert.match(text(), /page\.history\.title.*part\.unread/s);
    busy = [];
    await again();
    assert.doesNotMatch(text(), /part\.unread/);
    assert.match(text(), /page\.versions\.empty/);
  });
}

for (const kind of ['post', 'page', 'blog']) {
  test(`${kind}: custom fields, tags and the template stay as stored when what surrounds them was not read`, async () => {
    busy = ['/article/r1', '/page/r1', '/blog/r1', '/tags', '/templates', '/authors', '/blogs'];
    await open(kind);
    assert.match(text(), /customField\.title.*part\.unread/s);
    assert.equal(all('TextField', ({ label }) => label === 'note').length, 0);
    await type('Typed');
    await save();
    assert.deepEqual(writes().map(({ body }) => body), [{ version: 1, title: 'Typed' }]);
    busy = [];
    await again();
    assert.equal(one('TextField', ({ label }) => label === 'note').value, 'Stored note');
  });
}

for (const kind of ['post', 'page', 'blog']) {
  test(`${kind}: a custom field kept on this device outlives a failed read of the fields`, async () => {
    await open(kind);
    await act(() => one('TextField', ({ label }) => label === 'note').onChange('Typed note'));
    await here.crash(leave);
    busy = ['/article/r1', '/page/r1', '/blog/r1'];
    await open(kind);
    assert.equal(here.drafts(), 1);
    busy = [];
    await again();
    await act(() => button('unsaved.device.restore').onClick());
    assert.equal(one('TextField', ({ label }) => label === 'note').value, 'Typed note');
  });
}

test('a menu whose translations could not be read says so, and saving it sends no names in other languages', async () => {
  const menu = { id: 'm1', title: 'Main', handle: 'main', version: 1, items: [], links: [] };
  const base = answer;
  api((call) => (call.path.startsWith('/content/menus/m1') && !call.path.endsWith('/translations')
    ? { ...menu, ...call.body } : base(call)));
  busy = ['/translations'];
  const Page = source('app/store/[handle]/content/menus/[id]/page.tsx').default;
  await show(await Page({ params: Promise.resolve({ handle: 'shop', id: 'm1' }) }));
  assert.match(text(), /product\.translations\.title.*part\.unread/s);
  busy = [];
  await again();
  assert.equal(one('TranslationsPanel').entries[0].value, 'Avant');
  assert.equal(writes().length, 0);
});

test('policies that could not be read are not an empty list, and their kept text is named', async () => {
  const { PolicySettings, UnreadPolicies } = source('components/PolicySettings.tsx');
  const policy = { policyType: 'refund_policy', title: 'Refunds', body: '<p>Stored</p>', handle: 'refund-policy', published: false, version: 1 };
  await show(element(PolicySettings, { handle: 'shop', policies: [policy], canManage: true }));
  await act(() => button('settings.policies.write').onClick());
  await act(() => one('RichTextEditor').onChange('<p>Typed</p>'));
  await here.crash(leave);
  await show(element(UnreadPolicies));
  assert.match(text(), /settings\.policies\.title.*part\.unread/s);
  assert.equal(all('RichTextEditor').length, 0);
  assert.equal(all('Banner', (props) => props.title.startsWith('part.unread.kept.title')).length, 1);
  assert.equal(here.drafts(), 1);
});

test('a written policy whose translations could not be read says so', async () => {
  const { PolicySettings } = source('components/PolicySettings.tsx');
  const policy = { policyType: 'refund_policy', title: 'Refunds', body: '<p>Stored</p>', handle: 'refund-policy', published: true, version: 1 };
  busy = ['/translations'];
  await show(element(PolicySettings, { handle: 'shop', policies: [policy], canManage: true }));
  await act(() => button('settings.policies.edit').onClick());
  assert.match(text(), /product\.translations\.title.*part\.unread/s);
  busy = [];
  await again();
  assert.equal(one('TranslationsPanel').entries[0].value, 'Avant');
});

test('a menu of the admin that could not be read says so, and comes back when asked', async () => {
  const { AdminShell } = source('components/AdminShell.tsx');
  const rows = [{ id: 'x', label: 'Extra', path: '/store/:handle/extra', section: 'primary', position: 1, moduleId: 'm', permission: 'content.read' }];
  api(({ path }) => (path.startsWith('/platform/navigation') ? rows : [{ id: 'm', available: true, routes: [] }]));
  const props = { handle: 'shop', storeName: 'Shop', stores: [], contributed: [], permissions: ['content.read'], access: [] };
  await show(element(AdminShell, { ...props, navigationUnread: true }));
  const frame = () => one('AdminFrame');
  const said = await mount(frame().navNotice);
  assert.match(text(), /nav\.unread\.menu/);
  await again();
  await said();
  assert.equal(frame().navNotice, undefined);
  assert.equal(all('AdminFrame').length, 1);
});
