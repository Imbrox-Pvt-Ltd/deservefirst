/**
 * Storefront · tests/contact-and-icon.test.mjs
 * A refused message keeps its words and is sent once; the contact address opens
 * the form again; a site without an icon has no error.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const FORM =
  "{% form 'contact' %}{% for m in form.errors.messages %}<b>{{ m[1] }}</b>{% endfor %}" +
  '<input name="name" value="{{ form.name }}"><textarea>{{ form.body }}</textarea>{% endform %}';

function site({ icon, contactPage = null, pages = {}, closed = false } = {}) {
  const sent = [];
  let room = true;
  const theme = new InMemoryThemeSource({
    'layout/theme.liquid': '<html><head></head><body>{{ content_for_layout }}</body></html>',
    'templates/index.liquid': FORM,
    'templates/page.liquid': `<h1>{{ page.title }}</h1>${FORM}`,
    'templates/404.liquid': 'MISSING',
    'config/settings_data.json': JSON.stringify({ current: icon === undefined ? {} : { favicon: icon } }),
  });
  const handler = new StorefrontHandler(
    {
      resolve: async () => ({
        storeId: 's1', theme, themeVersion: `v${icon}`, closed,
        submissions: { contact: async (message) => { sent.push(message); } },
        data: {
          shop: async () => ({ id: 's1', handle: 'demo', name: 'Demo', domain: 'demo.example', currency: 'USD', defaultLocale: 'en', enabledLocales: ['en', 'fr'] }),
          settings: async () => ({}), redirects: async () => [],
          pageByHandle: async (handle) => pages[handle] ?? null,
          contactPageHandle: async () => contactPage,
        },
      }),
    },
    { submissionLimit: async () => ({ allowed: room, retryAfterSeconds: 20 }) },
  );
  const ask = (path, form, method = form ? 'POST' : 'GET') =>
    handler.handle({ host: 'demo.example', path, query: '', method, form, origin: 'https://demo.example' });
  return { ask, sent, allow: (value) => { room = value; } };
}

const message = { form_type: 'contact', name: 'Zoé "Z"', email: 'z@example.test', body: 'Hello <there>' };
const page = (handle, title) => ({ id: handle, handle, title, body: '' });

test('a message there is no room for stays in the form, and is sent once when there is', async () => {
  const { ask, sent, allow } = site();
  allow(false);
  const refused = await ask('/fr/contact', message);
  assert.equal(refused.status, 429);
  assert.equal(refused.headers['retry-after'], '20');
  assert.equal(refused.headers['cache-control'], 'no-store');
  assert.match(refused.headers['content-type'], /^text\/html/);
  assert.match(refused.body, /<b>Trop de tentatives/);
  assert.match(refused.body, /value="Zoé &(quot|#34);Z&(quot|#34);"/);
  assert.match(refused.body, /Hello &lt;there&gt;/);
  assert.equal(sent.length, 0);

  allow(true);
  assert.equal((await ask('/fr/contact', message)).status, 303);
  assert.equal(sent.length, 1);
});

test('a mistake keeps the name as well', async () => {
  const { ask, sent } = site();
  const refused = await ask('/contact', { ...message, email: 'nope', name: 'Zoé' });
  assert.equal(refused.status, 422);
  assert.match(refused.body, /value="Zoé"/);
  assert.equal(sent.length, 0);
});

test('opening the address a form was sent to leads back to the form', async () => {
  const to = async (options, path = '/contact') => {
    const { status, headers } = await site(options).ask(path);
    return [status, headers.location, headers['cache-control']];
  };
  const pages = { 'write-to-us': page('write-to-us', 'Write'), contact: page('contact', 'Contact') };
  assert.deepEqual(await to({ pages, contactPage: 'write-to-us' }), [302, '/pages/write-to-us', 'no-store']);
  assert.deepEqual(await to({ pages }, '/fr/contact'), [302, '/fr/pages/contact', 'no-store']);
  assert.deepEqual(await to({}), [302, '/', 'no-store']);
});

test('the browser’s own request for an icon gets the theme’s, or nothing', async () => {
  const none = await site().ask('/favicon.ico');
  assert.deepEqual([none.status, none.body, none.headers.location], [204, '', undefined]);
  const own = await site({ icon: 'https://files.example/icon.png?v=2' }).ask('/favicon.ico');
  assert.deepEqual([own.status, own.headers.location], [302, 'https://files.example/icon.png?v=2&width=96']);
  const stored = await site({ icon: '/shop/icon é.png' }).ask('/favicon.ico');
  assert.match(stored.headers.location, /^https?:\/\/demo\.example\/files\/shop\/icon%20%C3%A9\.png\?width=96$/);
});
