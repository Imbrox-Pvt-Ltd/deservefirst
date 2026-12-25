/**
 * Web · tests/editor-keeps-typing.test.mjs
 * Whatever fails, the form stays and so does everything typed in it.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { entry, props as entryProps } from './entry-form.mjs';
import { act, all, api, asked, element, mount, navigations, one, refuse, source, toasts, tooMany } from './mount.mjs';

const entryWords = { ...entry, values: { name: 'Before' } };
const clock = { timeZone: 'Asia/Kolkata', locale: 'en' };
const rights = { manage: true, publish: true };
const seo = { title: null, description: null, canonicalUrl: null, noIndex: false, noFollow: false };
const record = {
  id: 'r1', version: 1, title: 'Before', body: '<p>before</p>', handle: 'before', status: 'draft',
  excerpt: null, publishedAt: null, scheduledAt: null, templateSuffix: null, tags: [], image: null,
  blogId: 'b1', authorUserId: null, authorName: null, commentPolicy: 'disabled', seo,
};
const words = {
  translations: {
    locale: 'fr', locales: ['en', 'fr'], translatable: ['fr'],
    entries: [{ field: 'title', source: 'Before', value: '', outdated: false }],
  },
};

const screens = {
  post: () => element(source('components/BlogPostEditor.tsx').BlogPostEditor, {
    handle: 'shop', post: record, seo, blogs: [], authors: [], tags: [], templates: [], revisions: [], clock, rights, ...words,
  }),
  page: () => element(source('components/PageEditor.tsx').PageEditor, {
    handle: 'shop', page: record, seo, templates: [], history: [], revisions: [], clock, rights, ...words,
  }),
  blog: () => element(source('components/BlogDetail.tsx').BlogDetail, {
    handle: 'shop', blog: record, seo, templates: [], rights, ...words,
  }),
  entry: () => element(source('components/MetaobjectEntryForm.tsx').MetaobjectEntryForm, {
    ...entryProps, entry: entryWords, seo, clock, rights, ...words,
  }),
};
/** What was sent as the record's title: an entry has it among its fields. */
const titleOf = ({ body }) => body.title ?? body.values?.name;

const title = () => one('TextField', (props) => props.label.endsWith('field.title') || /^field\.required.*Name/.test(props.label));
const type = (value) => act(() => title().onChange(value));
const save = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const tryAgain = () => act(() => one('Button', (props) => props.children === 'cms.tryAgain').onClick());
const said = () => all('Banner').flatMap((props) => [props.title, ...all('Text').map((entry) => entry.children)]).join(' | ');
const writes = () => asked.filter((call) => call.method !== 'GET');
const saves = ({ method, body }) => (method === 'PATCH' ? { ...record, ...body, version: body.version + 1 } : []);

let leave = async () => {};
afterEach(() => leave());

const failures = {
  'too many requests': [() => { throw tooMany(); }, 'error.rateLimited {"seconds":1}'],
  'a server error': [() => { throw refuse(500); }, 'cms.save.serverError'],
  'no answer from the API': [() => { throw new TypeError('fetch failed'); }, 'cms.save.unreachable'],
  'an ended session': [({ path }) => {
    if (path === '/auth/session') return null;
    // Sent as 400, though the envelope says 422.
    throw refuse(400, { code: 'validation_failed' });
  }, 'cms.save.signedOut'],
};

for (const [kind, screen] of Object.entries(screens)) {
  for (const [name, [answer, sentence]] of Object.entries(failures)) {
    test(`${kind}: a save refused by ${name} keeps the typing, says so, and tries again when asked`, async () => {
      api(answer);
      leave = await mount(screen());
      await type('Typed');
      await save();

      assert.equal(title().value, 'Typed');
      assert.ok(said().includes(sentence), said());
      assert.equal(writes().length, 1, 'a write is never repeated by itself');

      // More typing after the failure is what Try again sends.
      await type('Typed more');
      api(saves);
      await tryAgain();
      assert.deepEqual(writes().map(titleOf), ['Typed more']);
      assert.equal(title().value, 'Typed more');
      assert.equal(all('ContextualSaveBar').length, 0);
      assert.equal(all('Banner').length, 0);
    });
  }

  test(`${kind}: a browser that cannot reach the server keeps the typing`, async (t) => {
    api(saves);
    const actions = source('app/actions/content-admin.ts');
    for (const name of ['savePost', 'savePageRecord', 'saveBlog', 'saveEntry', 'saveTranslations']) {
      const real = actions[name];
      actions[name] = async () => { throw new TypeError('Failed to fetch'); };
      t.after(() => { actions[name] = real; });
    }
    leave = await mount(screen());
    await type('Typed');
    await save();
    assert.equal(title().value, 'Typed');
    assert.ok(said().includes('cms.save.unreachable'));

    // The languages are saved beside the form and must not cost it either.
    await act(() => one('TranslationsPanel').onChange('title', 'Tapé'));
    await act(() => one('Button', (props) => props.children === 'product.translations.save').onClick());
    assert.equal(title().value, 'Typed');
    assert.equal(one('TranslationsPanel').entries[0].value, 'Tapé');
  });

  test(`${kind}: a save never draws the route again`, async () => {
    api(saves);
    leave = await mount(screen());
    await type('Typed');
    await save();
    assert.deepEqual(navigations, []);
    // The last read is for the translations: the original beside them has changed.
    assert.equal(asked.length, { post: 3, page: 4, blog: 1, entry: 3 }[kind], JSON.stringify(asked));
  });
}

for (const kind of ['post', 'page', 'entry']) {
  test(`${kind}: saved, then a failed refresh keeps what was typed since`, async () => {
    api((call) => {
      if (call.method === 'GET') throw tooMany();
      return saves(call);
    });
    leave = await mount(screens[kind]());
    await type('Saved');
    await save();
    assert.ok(said().includes('cms.outOfDate.title'), said());
    if (kind === 'page') assert.equal(toasts.at(-1), 'cms.saved.page');
    await type('Typed since');
    assert.equal(title().value, 'Typed since');

    // Trying again reads; it does not save, and does not touch the form.
    api((call) => (call.path.endsWith('/revisions') ? [{ id: 'v2', title: 'Saved', values: {} }] : []));
    await tryAgain();
    assert.deepEqual(writes(), []);
    assert.equal(title().value, 'Typed since');
    assert.equal(all('Banner').length, 0);
    assert.equal(all('ContextualSaveBar').length, 1, 'still unsaved');
  });
}

for (const [kind, words] of [['post', 'cms.saved.post'], ['blog', 'blogs.saved']]) {
  test(`${kind}: a save that worked is said once, a refused one is not`, async () => {
    toasts.length = 0;
    api(() => { throw refuse(500); });
    leave = await mount(screens[kind]());
    await type('Typed');
    await save();
    assert.deepEqual(toasts, []);
    api(saves);
    await tryAgain();
    assert.deepEqual(toasts, [words]);
  });
}

test('a refused restore or duplicate offers that again, not Save', async () => {
  api(() => { throw refuse(500); });
  leave = await mount(screens.post());
  const duplicate = one('Page').moreActions.find((action) => action.content === 'page.duplicate');
  await act(() => duplicate.onAction());
  api(() => ({ ...record, id: 'r2' }));
  await tryAgain();
  assert.deepEqual(writes().map((call) => call.path), ['/content/blog_posts/r1/duplicate']);
  assert.deepEqual(navigations, ['push /store/shop/content/articles/r2']);
  assert.equal(toasts.at(-1), 'cms.duplicated.post');
});

test('a new record is not created in whichever store another tab signed in to', async () => {
  const session = { storeId: 's2', stores: [{ id: 's1', handle: 'shop' }, { id: 's2', handle: 'other' }] };
  api(({ path }) => (path === '/auth/session' ? session : record));
  const { savePost } = source('app/actions/content-admin.ts');
  const result = await savePost('shop', null, { title: 'New' }, null);
  assert.equal(result.reason, 'cms.save.otherStore');
  assert.deepEqual(writes(), []);
});

test('every sentence used here exists in both languages', async () => {
  const { readFileSync } = await import('node:fs');
  const used = ['error.rateLimited', 'cms.tryAgain', 'cms.signIn', 'cms.outOfDate.title',
    ...['unreachable', 'unreadable', 'signedOut', 'otherStore', 'serverError'].map((name) => `cms.save.${name}`)];
  for (const language of ['en', 'fr']) {
    const words = readFileSync(new URL(`../../../packages/ui/src/i18n/${language}.ts`, import.meta.url), 'utf8');
    for (const key of used) assert.ok(words.includes(`'${key}':`), `${language} ${key}`);
  }
});

test('a post links to its own comments, and a post that is not saved yet does not', async () => {
  const manage = () => one('Page').secondaryActions.filter((action) => action.content === 'comments.manage');
  leave = await mount(screens.post());
  assert.deepEqual(manage().map((action) => action.url), ['/store/shop/content/comments?query=postId%3Ar1']);
  await leave();
  leave = await mount(element(screens.post().type, { ...screens.post().props, post: null }));
  assert.deepEqual(manage(), []);
});
