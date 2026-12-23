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
    'templates/404.liquid': 'missing',
    'templates/page.liquid': `plain {% form 'contact' %}{{ form.errors.messages.email }}{% endform %}`,
    'templates/page.wide.liquid': 'wide',
  });

const page = { id: 'p', handle: 'about', title: 'About', body: '', templateSuffix: null, publishedAt: null, updatedAt: null };

function site({ closed = false, suffix = null, cache = new MemoryPageCache() } = {}) {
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
