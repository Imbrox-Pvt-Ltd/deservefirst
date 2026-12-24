/**
 * apps/api · tests/writer-rights.e2e.test.mjs
 * What each ready-made role can really do, held against what it says.
 *
 * "Cannot publish" used to mean only that a draft stayed a draft: an author
 * could still rewrite, rename or delete whatever was already on the site, and a
 * policy or a menu, which have no draft, straight away. Over HTTP, with people
 * who were invited, for everything a store publishes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const US = 'seed-store-us';
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const run = Date.now().toString(36);
const LATER = new Date(Date.now() + 7 * 86_400_000).toISOString();

let api;
let owner;
let author;
let editor;
let crowd;

/** The answer's data, or a failure that shows the answer. */
const ok = async (promise, status) => {
  const answer = await promise;
  assert.ok(status ? answer.status === status : answer.status < 300, JSON.stringify(answer));
  return answer.data;
};
const refused = (answer) => [answer.status, answer.reason];

const file = (person, name) =>
  ok(person('POST', '/files/files', { name: `${name}-${run}.png`, mimeType: 'image/png', contentBase64: PNG }));

/** One of everything a store publishes, in every state it can be in. */
const world = async (person, tag) => {
  const name = (what) => `${what} ${tag} ${run}`;
  const blog = await ok(person('POST', '/content/blogs', { title: name('Journal') }));
  const shown = await file(person, `shown-${tag}`);
  const hidden = await file(person, `hidden-${tag}`);
  const post = (title, more) =>
    ok(person('POST', '/content/blog_posts', { blogId: blog.id, title: name(title), body: '<p>Words</p>', ...more }));
  const page = (title) => ok(person('POST', '/content/pages', { title: name(title), body: '<p>Words</p>' }));
  const posts = {
    live: await post('Live', { status: 'published', image: { fileId: shown.id } }),
    scheduled: await post('Later', { status: 'published', publishedAt: LATER }),
    draft: await post('Draft', { status: 'draft', image: { fileId: hidden.id } }),
  };
  const pages = { live: await page('Live page'), scheduled: await page('Later page'), draft: await page('Draft page') };
  await ok(person('POST', `/content/pages/${pages.live.id}/status`, { status: 'published', version: pages.live.version }));
  await ok(person('POST', `/content/pages/${pages.scheduled.id}/schedule`, { scheduledAt: LATER, version: pages.scheduled.version }));
  const menu = await ok(person('POST', '/content/menus', { title: name('Menu'), handle: `menu-${tag}-${run}`, items: [] }));
  const refund = (await ok(person('GET', '/content/policies'))).find((policy) => policy.policyType === 'refund');
  await ok(person('PATCH', '/content/policies/refund', { version: refund?.version ?? 0, body: '<p>Thirty days.</p>' }));
  return { blog, posts, pages, menu, shown, hidden };
};

const read = async (person, kind, id) =>
  ok(person('GET', kind === 'menus' ? `/content/menus/${id}/detail` : kind === 'blogs' ? `/content/blogs/${id}` : `/content/${kind}/${id}/detail`));

/** Every way to change one post or page, by the address that does it. */
const changes = async (person, kind, record) => {
  const at = `/content/${kind}/${record.id}`;
  const { version } = await read(person, kind, record.id);
  const [revision] = await ok(person('GET', `${at}/revisions`));
  return {
    rename: () => person('PATCH', at, { version, title: `Changed ${run}` }),
    address: () => person('PATCH', at, { version, handle: `moved-${run}` }),
    listing: () => person('PATCH', `${at}/seo`, { title: 'Changed' }),
    translation: () => person('PATCH', `${at}/translations`, { locale: 'fr-CA', values: { title: 'Changé' } }),
    ...(revision ? { restore: () => person('POST', `${at}/revisions/${revision.id}/restore`, { version }) } : {}),
    delete: () => person('DELETE', at),
  };
};

before(async () => {
  if (!OWN_API_WANTED) {
    console.log(skipNote('writer rights', OWN_API_NEEDS));
    return;
  }
  api = await startOwnApi('_writer', { MAIL_TRANSPORT: 'memory' });
  crowd = people(api.url, run);
  owner = await crowd.signIn('dev@acme.test');
  await owner('POST', '/auth/switch-store', { storeId: US });
  await ok(owner('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-CA'] }));
  author = await crowd.hire(owner, 'author', await crowd.readyMade(owner, 'blog-author'), [US]);
  editor = await crowd.hire(owner, 'editor', await crowd.readyMade(owner, 'content-editor'), [US]);
});

after(async () => api?.stop());

describe('who may change what readers see', { concurrency: 1 }, () => {
  test('an author changes drafts, and nothing that is live or on its way', async (t) => {
    if (!api) return t.skip();
    const made = await world(owner, 'author');

    for (const kind of ['blog_posts', 'pages']) {
      const records = kind === 'pages' ? made.pages : made.posts;
      for (const state of ['live', 'scheduled']) {
        const before = await read(owner, kind, records[state].id);
        for (const [what, change] of Object.entries(await changes(author, kind, records[state]))) {
          assert.deepEqual(refused(await change()), [403, `content.live.${state}`], `${what} a ${state} ${kind}`);
        }
        assert.deepEqual(await read(owner, kind, records[state].id), before);
      }
      const bulk = await ok(author('POST', `/content/${kind}/bulk`, { action: 'delete', ids: [records.live.id] }));
      assert.equal(JSON.stringify(bulk).includes('content.live.live'), true, JSON.stringify(bulk));
      await read(owner, kind, records.live.id);

      // The copy is theirs to work on.
      const copy = await ok(author('POST', `/content/${kind}/${records.live.id}/duplicate`, {}));
      assert.equal(copy.status, 'draft');
      const draft = await changes(author, kind, records.draft);
      for (const what of ['rename', 'listing', 'translation', 'delete']) await ok(draft[what]());
    }

    const tagged = await ok(author('POST', '/content/blog_posts/bulk', { action: 'add_tags', tags: ['x'], ids: [made.posts.live.id] }));
    assert.ok(JSON.stringify(tagged).includes('content.live.live'), JSON.stringify(tagged));
  });

  test('an author cannot touch what has no draft: policies, menus and blogs', async (t) => {
    if (!api) return t.skip();
    const { blog, menu } = await world(owner, 'always');
    for (const [what, method, path, body] of [
      ['write a policy', 'PATCH', '/content/policies/refund', { version: 1, body: '<p>None.</p>' }],
      ['translate a policy', 'PATCH', '/content/policies/refund/translations', { locale: 'fr-CA', values: { body: 'Rien' } }],
      ['make a menu', 'POST', '/content/menus', { title: 'Mine', handle: `mine-${run}`, items: [] }],
      ['change a menu', 'PATCH', `/content/menus/${menu.id}`, { version: menu.version, title: 'Mine', items: [] }],
      ['translate a menu', 'PATCH', `/content/menus/${menu.id}/translations`, { locale: 'fr-CA', values: { title: 'X' } }],
      ['delete a menu', 'DELETE', `/content/menus/${menu.id}`],
      ['make a blog', 'POST', '/content/blogs', { title: 'Mine' }],
      ['change a blog', 'PATCH', `/content/blogs/${blog.id}`, { version: blog.version, title: 'Mine' }],
      ['open its comments', 'PATCH', `/content/blogs/${blog.id}`, { version: blog.version, commentPolicy: 'open' }],
      ['list a blog', 'PATCH', `/content/blogs/${blog.id}/seo`, { title: 'Mine' }],
      ['translate a blog', 'PATCH', `/content/blogs/${blog.id}/translations`, { locale: 'fr-CA', values: { title: 'X' } }],
      ['delete a blog', 'DELETE', `/content/blogs/${blog.id}`],
    ]) {
      assert.deepEqual(refused(await author(method, path, body)), [403, 'content.live.always'], what);
    }
    const [policy] = (await ok(owner('GET', '/content/policies'))).filter((entry) => entry.policyType === 'refund');
    assert.equal(policy.body, '<p>Thirty days.</p>');
  });

  test('nor what other permissions guard: comments, redirects, themes, Preferences', async (t) => {
    if (!api) return t.skip();
    for (const [method, path, body] of [
      ['POST', '/content/comments', { postId: 'x', body: 'Hello', status: 'published' }],
      ['PATCH', '/content/comments/x', { status: 'published', version: 1 }],
      ['DELETE', '/content/comments/x'],
      ['POST', '/content/comments/bulk', { action: 'approve', ids: ['x'] }],
      ['POST', '/storefront/redirects', { fromPath: '/a', toPath: '/b' }],
      ['PATCH', '/storefront/preferences', { title: 'Mine' }],
    ]) {
      const { status } = await author(method, path, body);
      assert.ok([403, 404, 405].includes(status), `${method} ${path} answered ${status}`);
    }
  });

  test('a picture on the site is changed by whoever may publish', async (t) => {
    if (!api) return t.skip();
    const { shown, hidden } = await world(owner, 'files');
    const at = `/files/files/${shown.id}`;
    assert.equal((await ok(author('GET', at))).locked, true);
    assert.equal((await ok(editor('GET', at))).locked, false);
    for (const change of [
      () => author('PATCH', at, { version: shown.version, alt: 'Changed' }),
      () => author('PATCH', at, { version: shown.version, name: 'changed.png' }),
      () => author('DELETE', at),
    ]) {
      assert.deepEqual(refused(await change()), [403, 'content.live.file']);
    }
    const loose = await file(author, 'loose');
    const { deleted, failed } = await ok(author('POST', '/files/bulk-delete', { ids: [shown.id, loose.id] }));
    assert.deepEqual([deleted, failed], [[loose.id], [shown.id]]);

    assert.equal((await ok(author('GET', `/files/files/${hidden.id}`))).locked, false, 'only a draft shows it');
    await ok(author('PATCH', `/files/files/${hidden.id}`, { version: hidden.version, alt: 'Mine' }));
    await ok(editor('PATCH', at, { version: shown.version, alt: 'Changed' }));
  });

  test('an editor does all of it, and another organisation none of it', async (t) => {
    if (!api) return t.skip();
    const made = await world(editor, 'editor');
    const outsider = await crowd.signUp('outsider');
    const elsewhere = await ok(outsider('POST', '/stores', { name: 'Elsewhere', handle: `elsewhere-${run}` }));
    await ok(outsider('POST', '/auth/switch-store', { storeId: elsewhere.id }));
    for (const kind of ['blog_posts', 'pages']) {
      const record = (kind === 'pages' ? made.pages : made.posts).live;
      const { version } = await read(editor, kind, record.id);
      assert.equal((await outsider('PATCH', `/content/${kind}/${record.id}`, { version, title: 'Theirs' })).status, 404);
      assert.equal((await outsider('DELETE', `/content/${kind}/${record.id}`)).status, 404);
      const change = await changes(editor, kind, record);
      for (const what of ['rename', 'listing', 'translation', 'delete']) await ok(change[what]());
    }
    await ok(editor('PATCH', `/content/blogs/${made.blog.id}`, { version: made.blog.version, commentPolicy: 'open' }));
    await ok(editor('DELETE', `/content/menus/${made.menu.id}`));
  });
});

test('the organisation is described to whoever may read it', async (t) => {
  if (!api) return t.skip();
  for (const person of [author, editor]) {
    const answer = await person('GET', '/auth/organization');
    assert.equal(answer.status, 403, JSON.stringify(answer));
    assert.equal(answer.data ?? null, null);
    assert.ok((await person('GET', '/auth/session')).data.organizationId, 'their own screens know where they are');
  }
  assert.ok((await ok(owner('GET', '/auth/organization'))).stores.length > 1);
});

test('a store administrator runs one store, and nothing of the organisation', async (t) => {
  if (!api) return t.skip();
  const runner = await crowd.hire(owner, 'runner', await crowd.readyMade(owner, 'store-administrator'), [US]);
  const { permissions } = (await runner('GET', '/auth/session')).data;
  assert.ok(['content.publish', 'store.settings.manage', 'store.staff.manage', 'store.themes.manage'].every((key) => permissions.includes(key)));
  assert.deepEqual(permissions.filter((key) => key.startsWith('organization.') || /^stores\./.test(key)), []);

  assert.equal((await runner('GET', '/auth/store-profile')).status, 200);
  await ok(runner('POST', '/content/menus', { title: 'Theirs', handle: `theirs-${run}`, items: [] }));
  for (const [method, path, body] of [
    ['GET', '/auth/organization'],
    ['PATCH', '/auth/organization', { name: 'Taken', version: 1 }],
    ['GET', '/auth/organization/roles'],
    ['POST', '/stores', { name: 'Another', handle: `another-${run}` }],
  ]) {
    assert.equal((await runner(method, path, body)).status, 403, `${method} ${path}`);
  }
  assert.ok((await runner('POST', '/auth/switch-store', { storeId: 'seed-store-in' })).status >= 400);

  // Their own staff, in their own store, and nobody over the organisation.
  const { data: staff } = await runner('GET', '/auth/organization/users');
  assert.deepEqual(staff.stores.map((store) => store.id), [US]);
  assert.ok(staff.roles.every((role) => !role.wholeOrganization));
  assert.ok(staff.roles.some((role) => role.preset === 'blog-author'));
});

test('nobody signed in is told to sign in, not to choose a store', async (t) => {
  if (!api) return t.skip();
  for (const path of ['/content/blog_posts', '/content/pages', '/platform/store-modules']) {
    assert.equal((await crowd.ask(null, 'GET', path)).status, 401, path);
  }
});
