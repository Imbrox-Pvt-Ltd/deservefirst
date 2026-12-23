/**
 * Storefront · tests/private-store.test.mjs
 * A private store shows its password page and nothing else.
 *
 * The data double THROWS for everything but the store's own row while the store
 * is shut, so a leak fails here even when the page would have hidden it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import { hashPassword, verifyPassword } from '../../../dist/auth/domain/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { AccessService } from '../../../dist/storefront/application/index.js';
import { signContentPreview, openContentPreview } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const SECRET = 'a-secret-for-these-tests';
const PASSWORD = 'open sesame';
const HASH = await hashPassword(PASSWORD);
const OTHER_HASH = await hashPassword(PASSWORD);

const THEME = {
  'layout/theme.liquid':
    '<html><body>{% for l in linklists["main-menu"].links %}<a href="{{ l.url }}">{{ l.title }}</a>{% endfor %}' +
    '{{ blogs["news"].title }}{{ all_products["linen"].title }}{{ content_for_layout }}</body></html>',
  'templates/index.liquid': 'Home',
  'templates/404.liquid': 'Themed not found',
  'templates/blog.liquid': '<h1>{{ blog.title }}</h1>',
  'templates/article.liquid': '<h1>{{ article.title }}</h1>{{ article.content }}',
  'templates/password.liquid':
    'THEME PASSWORD [{{ shop.password_message }}] {% form "storefront_password" %}' +
    '{{ form.errors.messages.form }}<input type="password" name="password">{% endform %}',
  'assets/theme.css': 'body{}',
};

const article = { id: 'a1', blogId: 'b1', handle: 'secret-post', title: 'Secret post', body: '<p>Secret words</p>' };
const blog = { id: 'b1', handle: 'news', title: 'Secret news' };
const shop = async () => ({ id: 's', name: 'Quiet', handle: 'q', domain: 'q.test', currency: 'EUR', enabledLocales: ['en', 'fr'], defaultLocale: 'en' });
const DATA = {
  shop,
  settings: async () => ({}),
  metafieldsOf: async () => ({}),
  image: () => null,
  pageByHandle: async () => null,
  blogByHandle: async (handle) => (handle === 'news' ? blog : null),
  articleByHandle: async (_blog, handle) => (handle === 'secret-post' ? article : null),
  savedContent: async (kind, id) =>
    kind === 'article' && id === 'a1'
      ? { kind, blogHandle: 'news', path: '/blogs/news/secret-post', row: { ...article, title: 'Draft title' } }
      : null,
  articlesOfBlog: () => [article],
  articleCountOfBlog: () => 1,
  blogOfArticle: () => blog,
  tagsOfBlog: () => [],
  adjacentArticles: async () => ({ previous: null, next: null }),
  feedArticles: async () => [article],
  policies: async () => ({}),
  policyByHandle: async () => null,
  redirects: async () => [{ from: '/old', to: '/blogs/news/secret-post' }],
  search: async () => ({ products: [], collections: [], pages: [], articles: [article], queries: [] }),
  sitemapEntries: async () => [{ loc: 'https://q.test/blogs/news/secret-post' }],
  productByHandle: async () => null,
  draftRequest: async () => ({ items: [], currency: 'EUR' }),
};

function site({ theme = THEME, access, suspended = false, isOpen = true, storeId = 'store_1', ...options } = {}) {
  const state = {
    access: { state: 'private', passwordHash: HASH, message: null, version: 1, ...access },
    isOpen,
    spent: 0,
    verified: 0,
    subscribed: [],
  };
  // Asked for anything but the store itself while shut, it says so.
  const data = new Proxy(DATA, {
    get(target, name) {
      if (state.sealed && !['shop', 'settings', 'search', 'metafieldsOf', 'image'].includes(String(name)) && name in target) {
        return () => { throw new Error(`a private store read ${String(name)}`); };
      }
      return target[name];
    },
  });
  const store = {
    storeId, suspended, data,
    theme: new InMemoryThemeSource(theme),
    submissions: { contact: async (message) => void state.subscribed.push(message) },
  };
  const handler = new StorefrontHandler(
    { resolve: async () => store },
    {
      isOpen: async () => state.isOpen,
      accessFor: async () => state.access,
      visits: {
        secret: SECRET,
        verify: async (password, hash) => ((state.verified += 1), verifyPassword(password, hash)),
        limit: async () => ({ allowed: (state.spent += 1) <= 3, retryAfterSeconds: 30 }),
        refund: async () => void (state.spent -= 1),
      },
      linklists: async () => [{ handle: 'main-menu', title: 'Main', links: [{ title: 'Secret link', url: '/blogs/news' }] }],
      openContentPreview: (id, token) => openContentPreview(SECRET, id, token),
      pageCache: new MemoryPageCache(),
      ...options,
    },
  );
  const get = (address, extra = {}) => {
    const [path, query = ''] = address.split('?');
    return handler.handle({ host: 'q.test', path, query, method: 'GET', ...extra });
  };
  const post = (path, form, extra = {}) =>
    get(path, { method: 'POST', origin: 'https://q.test', form, clientIp: '1.2.3.4', ...extra });
  const enter = async (password = PASSWORD, form = {}) => {
    const response = await post('/password', { password, ...form });
    return { response, cookies: response.headers['set-cookie']?.split(';')[0] ?? null };
  };
  return { get, post, enter, state };
}

const PAGES = [
  '/', '/blogs/news', '/blogs/news/secret-post', '/blogs/news/nothing-here', '/pages/none', '/old', '/search?q=secret',
  '/fr/blogs/news', '/cart', '/account/login', '/policies/privacy-policy', '/password', '/no/such/address',
];
const MACHINES = [
  '/blogs/news.atom', '/sitemap.xml', '/sitemap_article_1.xml', '/search/suggest?q=secret&section_id=x',
  '/recommendations/products?product_id=1&section_id=x', '/variants/1?section_id=x', '/cart.js',
];

test('every address answers the password page, kept by nobody and listed nowhere', async () => {
  const { get, state } = site();
  state.sealed = true;
  for (const [paths, status] of [[PAGES, 200], [MACHINES, 404]]) {
    for (const path of paths) {
      const response = await get(path);
      assert.equal(response.status, status, path);
      assert.match(response.body, /THEME PASSWORD/, path);
      // The address they typed comes back to them, and nothing more.
      assert.doesNotMatch(response.body.replace(/name="return_to" value="[^"]*"/, ''), /secret/i, path);
      assert.equal(response.headers['cache-control'], 'private, no-store', path);
      assert.equal(response.headers['x-robots-tag'], 'noindex, nofollow', path);
      assert.equal(response.headers.link, undefined, path);
      assert.equal(response.headers.location, undefined, path);
      assert.equal(response.cacheKey, null, path);
    }
  }
});

test('robots.txt refuses every crawler and names no sitemap; the theme\'s own files are served', async () => {
  const { get } = site();
  const robots = await get('/robots.txt');
  assert.match(robots.body, /Disallow: \/$/m);
  assert.doesNotMatch(robots.body, /Sitemap/);
  assert.equal(robots.headers['cache-control'], 'no-store');
  assert.equal((await get('/assets/theme.css')).status, 200);
});

test('nothing can be written to a private store but its password and its newsletter form', async () => {
  const { post, state } = site();
  state.sealed = true;
  for (const [path, form] of [
    ['/blogs/news/secret-post/comments', { author: 'A', email: 'a@b.test', body: 'x' }],
    ['/contact', { form_type: 'contact', email: 'a@b.test', body: 'x' }],
    ['/cart/add', { id: 'v1' }],
    ['/account/login', {}],
  ]) {
    const response = await post(path, form);
    assert.equal(response.status, 403, path);
    assert.match(response.body, /THEME PASSWORD/, path);
  }
  assert.equal(state.subscribed.length, 0);

  const joined = await post('/contact', { form_type: 'customer', email: 'a@b.test', body: 'Newsletter', return_to: '/' });
  assert.equal(joined.status, 303);
  assert.equal(joined.headers['cache-control'], 'private, no-store');
});

test('the password lets a visitor in, to the page they asked for, and is kept by no cache', async () => {
  const { get, enter } = site();
  const { response, cookies } = await enter(PASSWORD, { return_to: '/blogs/news/secret-post' });
  assert.equal(response.status, 303);
  assert.equal(response.headers.location, '/blogs/news/secret-post');
  assert.match(response.headers['set-cookie'], /HttpOnly; SameSite=Lax/);

  const page = await get('/blogs/news/secret-post', { cookies });
  assert.match(page.body, /Secret words/);
  assert.equal(page.headers['cache-control'], 'private, no-store');
  assert.equal(page.headers['x-robots-tag'], 'noindex, nofollow');
  assert.equal(page.cacheKey, null);
  // And the next visitor is not handed that page.
  assert.match((await get('/blogs/news/secret-post')).body, /THEME PASSWORD/);
  // A crawler's answer does not depend on whose cookie it carries.
  assert.match((await get('/robots.txt', { cookies })).body, /Disallow: \/$/m);
  assert.equal((await get('/password', { cookies })).headers.location, '/');
});

test('over HTTPS the cookie is one no other host can write, and the plain name is not read', async () => {
  const { get, post } = site();
  const response = await post('/password', { password: PASSWORD }, { secure: true });
  assert.match(response.headers['set-cookie'], /^__Host-df_visitor=.*; Secure$/);
  const value = response.headers['set-cookie'].split(';')[0].split('=')[1];
  assert.match((await get('/', { cookies: `__Host-df_visitor=${value}`, secure: true })).body, /Home/);
  assert.match((await get('/', { cookies: `df_visitor=${value}`, secure: true })).body, /THEME PASSWORD/);
});

test('a cookie is good for one store, one password and no longer than it says', async () => {
  const mine = site();
  const { cookies } = await mine.enter();
  assert.match((await mine.get('/', { cookies })).body, /Home/);
  assert.match((await site({ storeId: 'store_2' }).get('/', { cookies })).body, /THEME PASSWORD/);

  const [, expires, signature] = /=([^.]+)\.(.+)$/.exec(cookies);
  const later = (parseInt(expires, 36) + 1000).toString(36);
  for (const forged of [`${later}.${signature}`, `${expires}.${'0'.repeat(64)}`, 'x', `.${signature}`]) {
    assert.match((await mine.get('/', { cookies: `df_visitor=${forged}` })).body, /THEME PASSWORD/, forged);
  }

  // The same words set again are a new password.
  mine.state.access = { ...mine.state.access, passwordHash: OTHER_HASH };
  assert.match((await mine.get('/', { cookies })).body, /THEME PASSWORD/);
  mine.state.access = { ...mine.state.access, passwordHash: null };
  assert.match((await mine.get('/', { cookies })).body, /not open to visitors|THEME PASSWORD/);
});

test('a wrong password says so in the reader\'s language, and guesses run out', async () => {
  const { enter, state } = site();
  const wrong = await enter('nope', { return_to: '/fr/blogs/news' });
  assert.equal(wrong.response.status, 422);
  assert.equal(wrong.cookies, null);
  assert.match(wrong.response.body, /mot de passe est incorrect/);
  assert.match(wrong.response.body, /name="return_to" value="\/fr\/blogs\/news"/);

  // The right one costs nothing, however often it is used.
  for (let i = 0; i < 5; i += 1) assert.equal((await enter()).response.status, 303);
  await enter('nope');
  await enter('nope');
  const before = state.verified;
  const refused = await enter();
  assert.equal(refused.response.status, 429);
  assert.equal(refused.response.headers['retry-after'], '30');
  assert.equal(state.verified, before, 'and nothing was compared');
});

test('an empty, endless or foreign attempt is refused before it is compared', async () => {
  const { enter, post, state } = site();
  assert.equal((await enter('')).response.status, 422);
  assert.equal((await enter('x'.repeat(101))).response.status, 422);
  const foreign = await post('/password', { password: PASSWORD }, { origin: 'https://evil.test' });
  assert.equal(foreign.status, 403);
  assert.equal(foreign.headers['set-cookie'], undefined);
  assert.equal(state.verified, 0);
  assert.equal((await enter(PASSWORD, { return_to: '//evil.test/x' })).response.headers.location, '/');
  assert.equal((await enter(PASSWORD, { return_to: '/password' })).response.headers.location, '/');
});

test('signed preview links work on a private store, for what they name and nothing else', async () => {
  const { get } = site();
  const { token } = signContentPreview(SECRET, { storeId: 'store_1', kind: 'article', id: 'a1' });
  const draft = await get(`/blogs/news/secret-post?content_preview=${token}`);
  assert.match(draft.body, /Draft title/);
  assert.equal(draft.headers['cache-control'], 'private, no-store');
  const elsewhere = await get(`/blogs/news?content_preview=${token}`);
  assert.equal(elsewhere.status, 403);
  assert.doesNotMatch(elsewhere.body, /secret/i);
  assert.equal((await get('/?content_preview=made-up')).status, 403);
});

test('opening and closing is true on the very next request, whatever was cached', async () => {
  const { get, enter, state } = site({ access: { state: 'open' } });
  await get('/blogs/news');
  assert.equal((await get('/blogs/news')).headers['x-cache'], 'hit');
  assert.match((await get('/blogs/news.atom')).body, /Secret post/);

  state.access = { ...state.access, state: 'private' };
  assert.match((await get('/blogs/news')).body, /THEME PASSWORD/);
  assert.equal((await get('/blogs/news.atom')).status, 404);
  assert.equal((await get('/sitemap.xml')).status, 404);

  state.access = { ...state.access, state: 'open' };
  assert.match((await get('/blogs/news')).body, /Secret news/);
  assert.equal((await get('/password')).status, 302);
  assert.equal((await enter()).response.headers.location, '/');
});

test('suspended comes first, then the online store being off, then private', async () => {
  const cookies = (await site().enter()).cookies;
  const bodyOf = async (options) => {
    const { get } = site(options);
    const response = await get('/', { cookies });
    return [response.status, response.body];
  };
  const suspended = await bodyOf({ suspended: true });
  const off = await bodyOf({ isOpen: false });
  assert.equal(suspended[0], 503);
  assert.equal(off[0], 503);
  assert.notEqual(suspended[1], off[1]);
  for (const state of ['private', 'open']) {
    assert.deepEqual(await bodyOf({ suspended: true, isOpen: false, access: { state } }), suspended);
    assert.deepEqual(await bodyOf({ suspended: true, access: { state } }), suspended);
    // Not even the password gets past a store that is switched off.
    assert.deepEqual(await bodyOf({ isOpen: false, access: { state } }), off);
  }
  assert.equal((await bodyOf({}))[0], 200);
});

test('a theme that cannot ask for the password is replaced by the platform\'s page', async () => {
  const { 'templates/password.liquid': _gone, ...none } = THEME;
  const themes = {
    'no template': none,
    'nowhere to type': { ...THEME, 'templates/password.liquid': 'Coming soon' },
    'a broken one': { ...THEME, 'templates/password.liquid': '{% if %}{{ | }}' },
    'an unreadable one': { ...none, 'templates/password.json': '{ not json' },
  };
  for (const [name, theme] of Object.entries(themes)) {
    const message = 'Back <b>soon</b>\nSee you';
    const { get, enter } = site({ theme, access: { message } });
    const response = await get('/blogs/news');
    assert.equal(response.status, 200, name);
    assert.match(response.body, /This site is private[\s\S]*name="password"/, name);
    assert.match(response.body, /Back &lt;b&gt;soon&lt;\/b&gt;<br>See you/, name);
    assert.equal(response.headers['cache-control'], 'private, no-store', name);
    assert.match(response.headers['x-robots-tag'], /noindex/, name);
    assert.match((await get('/fr/blogs/news')).body, /Ce site est privé/, name);
    assert.match((await enter('nope')).response.body, /role="alert"/, name);
    assert.equal((await enter()).response.status, 303, name);
  }
  // With no password there is nothing to type, so the theme's own words stand.
  const quiet = { access: { passwordHash: null } };
  assert.match((await site({ ...quiet, theme: themes['nowhere to type'] }).get('/')).body, /Coming soon/);
  const bare = (await site({ ...quiet, theme: none }).get('/')).body;
  assert.match(bare, /not open to visitors yet/);
  assert.doesNotMatch(bare, /<input/);
});

test('the visitor message reaches a theme as text', async () => {
  const { get } = site({ access: { message: '<script>x</script>\nHi' } });
  const { body } = await get('/');
  assert.match(body, /\[&lt;script&gt;x&lt;\/script&gt;<br>Hi\]/);
  assert.doesNotMatch(body, /<script>x/);
});

for (const [name, folder] of [['starter', 'seed-theme'], ['Folio', 'blog-theme']]) {
  test(`${name} draws its own password page in both languages`, async () => {
    const root = fileURLToPath(new URL(`../../../../../tools/platform-cli/${folder}/`, import.meta.url));
    const theme = Object.fromEntries(
      readdirSync(root, { recursive: true, withFileTypes: true })
        .filter((entry) => entry.isFile())
        .map((entry) => join(entry.parentPath, entry.name))
        .map((file) => [file.slice(root.length), readFileSync(file, 'utf8')]),
    );
    const { get, enter } = site({ theme, access: { message: 'We open in May.' } });
    const english = (await get('/')).body;
    assert.match(english, /action="\/password"/);
    assert.match(english, /We open in May\./);
    assert.match(english, /<label for="[^"]*password">Password<\/label>/);
    assert.doesNotMatch(english, /This site is private|translation missing/i);
    assert.match((await get('/fr')).body, /<label for="[^"]*password">Mot de passe<\/label>/);
    const wrong = (await enter('nope')).response.body;
    assert.match(wrong, /That password is not right/);
    assert.match(wrong, /aria-invalid="true"/);

    const shut = site({ theme, access: { passwordHash: null } });
    for (const [path, words] of [['/', /not open yet\. Please come back later/], ['/fr', /Merci de revenir plus tard/]]) {
      const page = (await shut.get(path)).body;
      assert.match(page, words, path);
      assert.doesNotMatch(page, /<form|<input|<button|storefront\.password/, 'nothing to type a password into');
    }
    const told = (await site({ theme, access: { passwordHash: null, message: 'We open in May.' } }).get('/')).body;
    assert.match(told, /We open in May\./);
    assert.doesNotMatch(told, /<input/);
  });
}

// --- the merchant's side ---

function settings(record = null) {
  const saved = [];
  const changes = [];
  const service = new AccessService({
    read: async () => record,
    write: async (next) => {
      if ((record?.version ?? 0) !== next.version - 1) return false;
      record = next;
      saved.push(next);
      return true;
    },
    hash: async (password) => `hash(${password})`,
    changed: async (change) => void changes.push(change),
  });
  return { service, saved, changes };
}

test('a store nothing was recorded for is private', async () => {
  assert.deepEqual(await settings().service.get(), { state: 'private', hasPassword: false, message: null, version: 0 });
});

test('only what is named changes, and the password is never given back', async () => {
  const { service, saved, changes } = settings();
  const first = await service.save({ password: 'sesame-1', message: '  Hello\r\nyou  ', expectedVersion: 0 });
  assert.deepEqual(first, { state: 'private', hasPassword: true, message: 'Hello\nyou', version: 1 });
  assert.ok(!JSON.stringify(first).includes('sesame'));
  assert.equal(saved[0].passwordHash, 'hash(sesame-1)');

  assert.equal((await service.save({ state: 'open' })).hasPassword, true);
  assert.deepEqual(changes.at(-1), { state: 'open', was: 'private' });
  assert.equal((await service.save({ password: null })).hasPassword, false);
});

test('what cannot be used is refused by name, and changes nothing', async () => {
  const { service, saved } = settings();
  for (const [input, reason, status] of [
    [{ state: 'closed' }, 'access.error.state', 422],
    [{ password: '12345' }, 'access.error.passwordShort', 422],
    [{ password: '        ' }, 'access.error.passwordShort', 422],
    [{ password: 'x'.repeat(101) }, 'access.error.passwordLong', 422],
    [{ message: 'x'.repeat(1001) }, 'access.error.messageLong', 422],
    [{ state: 'open', expectedVersion: 4 }, 'access.error.changed', 409],
  ]) {
    await assert.rejects(service.save(input), (error) => error.reason === reason && error.status === status, reason);
  }
  assert.equal(saved.length, 0);
});
