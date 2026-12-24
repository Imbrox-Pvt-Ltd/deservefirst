/**
 * Storefront · tests/theme-preview-http.test.mjs
 * A previewed theme, an alternate template and a form's answer, by request.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const theme = (name) =>
  new InMemoryThemeSource({
    'layout/theme.liquid': `<html><body>${name} {{ settings.ink }} {{ content_for_layout }}</body></html>`,
    'config/settings_data.json': JSON.stringify({ current: { ink: `${name}-ink` } }),
    'templates/index.liquid': 'home {% if form.posted_successfully? %}SENT{% endif %} {{ blogs["news"].title }}',
    'templates/page.fields.liquid': '{% for p in page.metafields.custom.people.value %}{{ p.system.handle }}{% endfor %}',
    'templates/page.nested.liquid': '{% for p in page.metafields.custom.people.value %}{% for q in page.metafields.custom.people.value %}.{% endfor %}{% endfor %}',
    'templates/404.liquid': 'missing',
    'templates/page.liquid': `plain {% form 'contact' %}{{ form.errors.messages.email }}{% endform %}`,
    'templates/page.wide.liquid': 'wide',
  });

const page = { id: 'p', handle: 'about', title: 'About', body: '', templateSuffix: null, publishedAt: null, updatedAt: null };

function site({ closed = false, suffix = null, people = 0, cache = new MemoryPageCache() } = {}) {
  const sent = [];
  const store = {
    storeId: 'store_1',
    theme: theme('LIVE'),
    themeVersion: 'v_live',
    closed,
    submissions: { contact: async (message) => void sent.push(message) },
    data: {
      shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD', enabledLocales: ['en', 'fr'], defaultLocale: 'en' }),
      pageByHandle: async (handle) => (handle === 'about' ? { ...page, templateSuffix: suffix } : null),
      blogByHandle: async (handle) => ({ id: 'b', handle, title: 'The News' }),
      redirects: async () => [],
      metafieldsOf: async () => ({ custom: { people: { namespace: 'custom', key: 'people', type: 'list.metaobject_reference', value: Array.from({ length: people }, (_, at) => `e${at}`) } } }),
      publishedEntries: async (ids) => ids.map((id) => ({ id, handle: id, type: 'person', name: id, fields: {} })),
    },
  };
  const handler = new StorefrontHandler(
    { resolve: async () => store },
    {
      pageCache: cache,
      previewFor: async (_store, query) => {
        const token = new URLSearchParams(query).get('preview_token');
        if (token === null) return null;
        if (token !== 'good') return 'expired';
        return { themeId: 't', token, theme: theme('DRAFT'), versionRef: 'v_live', suffix: null, designMode: query.includes('design_mode=1') };
      },
    },
  );
  const get = (path, query = '') => handler.handle({ host: 'shop.test', path, query, method: 'GET' });
  const post = (path, form) =>
    handler.handle({ host: 'shop.test', path, query: '', method: 'POST', origin: 'https://shop.test', form });
  return { get, post, sent };
}

test('a preview shows the other theme, privately, and leaves the live site alone', async () => {
  const { get } = site();
  await get('/');
  const preview = await get('/', 'preview_token=good');
  assert.match(preview.body, /DRAFT DRAFT-ink/);
  assert.equal(preview.headers['cache-control'], 'private, no-store');
  assert.match(preview.headers['x-robots-tag'], /noindex/);
  assert.match((await get('/')).body, /LIVE LIVE-ink/);
});

test('an expired link says so instead of showing the live theme', async () => {
  const response = await site().get('/', 'preview_token=old');
  assert.equal(response.status, 403);
  assert.doesNotMatch(String(response.body), /LIVE/);
});

test('a site that is not open yet can still be previewed', async () => {
  assert.match((await site({ closed: true }).get('/', 'preview_token=good')).body, /home/);
});

test('a page is rendered with the template it was given, or the usual one when that is gone', async () => {
  assert.match((await site({ suffix: 'wide' }).get('/pages/about')).body, /wide/);
  assert.match((await site({ suffix: 'deleted' }).get('/pages/about')).body, /plain/);
});

test('any page can name a blog', async () => {
  assert.match((await site().get('/')).body, /The News/);
});

test('a form is answered on the page it was sent from', async () => {
  const { post, sent } = site();
  const form = { form_type: 'contact', email: 'a@b.co', body: 'Hi', return_to: '/fr/pages/about' };
  const response = await post('/contact', form);
  assert.equal(response.headers.location, '/fr/pages/about?posted=sent');
  assert.equal(sent.length, 1);

  const refused = await post('/contact', { ...form, email: 'nope' });
  assert.equal(refused.status, 422);
  assert.match(refused.body, /plain/);

  const elsewhere = await post('/contact', { ...form, return_to: 'https://evil.test/' });
  assert.equal(elsewhere.headers.location, '/?posted=sent', 'no page is served at /contact');
});

test('nobody else is told their message was sent', async () => {
  const { get } = site();
  assert.match((await get('/', 'posted=sent')).body, /SENT/);
  assert.doesNotMatch((await get('/')).body, /SENT/);
  assert.match((await get('/', 'posted=sent')).body, /SENT/, 'nor served the page from before');
});

test('the editor is told which limit a page ran into, and visitors are not', async () => {
  const asked = async (people, query, suffix = 'fields') => String((await site({ suffix, people }).get('/pages/about', query)).body);
  const editor = 'preview_token=good&design_mode=1';
  assert.match(await asked(257, editor), /"cut":\["perPage"\]/);
  assert.match(await asked(256, editor), /"cut":\[\]/);
  assert.match(await asked(120, editor, 'nested'), /"cut":\[\]/);
  assert.match(await asked(150, editor, 'nested'), /"cut":\["shown"\]/, '150 entries, printed 22,500 times');
  assert.match(await asked(257, 'preview_token=good'), /"cut":\[\]/);
  assert.doesNotMatch(await asked(257, ''), /"cut"/);
});

test('a previewed page says again what it was, when the editor asks', async () => {
  const { body } = await site({ suffix: 'fields', people: 257 }).get('/pages/about', 'preview_token=good&design_mode=1');
  const script = /<script[^>]*data-theme-preview>([\s\S]*)<\/script>/.exec(String(body))[1];
  const told = [];
  const heard = [];
  const parent = { postMessage: (message) => told.push(message) };
  const window = { parent, scrollTo() {}, addEventListener: (type, run) => type === 'message' && heard.push(run) };
  const document = { addEventListener() {}, body: { append() {} }, createElement: () => ({ style: {}, setAttribute() {} }), getElementById: () => null };
  new Function('window', 'document', 'location', 'sessionStorage', script)(window, document, { pathname: '/pages/about' }, { getItem: () => null });
  const ask = (source) => heard.forEach((run) => run({ source, data: { source: 'theme-editor', type: 'ask' } }));
  ask({});
  assert.equal(told.length, 1, 'only the editor around it is answered');
  ask(parent);
  assert.deepEqual(told.map(({ type, referencesCut }) => [type, referencesCut]), [['ready', ['perPage']], ['ready', ['perPage']]]);
});
