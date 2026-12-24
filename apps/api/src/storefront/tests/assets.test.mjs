/**
 * Storefront · tests/assets.test.mjs
 * Serving a theme's own files.
 *
 * Nothing served them at all: the reference theme's homepage referenced 25
 * asset URLs and every one answered 404, so the storefront rendered correct
 * markup that loaded no stylesheet, no JavaScript and no images. "The
 * storefront works" had been measured in bytes of HTML, which is the one
 * measurement that cannot see this.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  assetPathFor,
  assetResponseFor,
  ASSET_CACHE_CONTROL,
  VERSIONED_CACHE_CONTROL,
} from '../../../dist/storefront/domain/index.js';
import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

// ------------------------------------------------------------- the URL

test('an assets URL becomes a theme path', () => {
  assert.equal(assetPathFor('/assets/theme.css'), 'assets/theme.css');
  assert.equal(assetPathFor('/assets/logo@2x.png'), 'assets/logo@2x.png');
});

test('only /assets is served, not the rest of the theme', () => {
  /**
   * `settings_data.json` describes a merchant's whole store setup and
   * `locales/` is nobody's business. Serving a directory because it exists is
   * how a config file ends up on the public internet.
   */
  for (const path of [
    '/config/settings_data.json',
    '/locales/en.default.json',
    '/layout/theme.liquid',
    '/templates/index.json',
    '/sections/header.liquid',
  ]) {
    assert.equal(assetPathFor(path), null, path);
  }
});

test('nothing nested and nothing empty', () => {
  assert.equal(assetPathFor('/assets/'), null);
  assert.equal(assetPathFor('/assets/sub/theme.css'), null);
  assert.equal(assetPathFor('/assets'), null);
  assert.equal(assetPathFor('/'), null);
});

test('a percent-encoded traversal is decoded before it is judged', () => {
  // Decoded here so `confinePath` sees what would actually be opened. The
  // result still has to survive that check, which is what refuses it.
  assert.equal(assetPathFor('/assets/%2e%2e%2fconfig%2fx.json'), null, 'a slash makes it nested');
});

// -------------------------------------------------------- the content type

test('the types a theme really serves are named exactly', () => {
  assert.match(assetResponseFor('assets/theme.css').contentType, /^text\/css/);
  assert.match(assetResponseFor('assets/theme.js').contentType, /^text\/javascript/);
  assert.equal(assetResponseFor('assets/logo.png').contentType, 'image/png');
  assert.equal(assetResponseFor('assets/font.woff2').contentType, 'font/woff2');
  assert.equal(assetResponseFor('assets/icon.svg').contentType, 'image/svg+xml');
});

test('an unknown type is sent as bytes nobody will interpret', () => {
  /**
   * The installer's allow-list is narrower than this map, but a theme that
   * reached the store some other way must not be able to serve HTML from the
   * merchant's own domain by naming a file `.htm`.
   */
  const decided = assetResponseFor('assets/page.htm');
  assert.equal(decided.contentType, 'application/octet-stream');
  assert.equal(decided.inline, false, 'and downloaded rather than rendered');
});

test('an unversioned URL revalidates; a versioned one is immutable', () => {
  /**
   * The distinction the whole scheme rests on. `asset_url` appends the theme's
   * version, so publishing a change produces different URLs and nothing can be
   * stale — which is what makes a year safe. A URL WITHOUT the version is the
   * same URL before and after a publish, so it gets minutes and revalidation.
   *
   * Getting this backwards would leave every visitor on an old stylesheet for a
   * year with no way to correct it.
   */
  assert.match(ASSET_CACHE_CONTROL, /must-revalidate/);
  assert.ok(!/immutable/.test(ASSET_CACHE_CONTROL));
  assert.match(VERSIONED_CACHE_CONTROL, /immutable/);

  assert.equal(assetResponseFor('assets/theme.css').cacheControl, ASSET_CACHE_CONTROL);
  assert.equal(assetResponseFor('assets/theme.css', true).cacheControl, VERSIONED_CACHE_CONTROL);
  // The type is unaffected by how long it may be kept.
  assert.equal(assetResponseFor('assets/x.htm', true).contentType, 'application/octet-stream');
});

// ------------------------------------------------------ through a response

const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><body>{{ content_for_layout }}</body></html>',
  'templates/index.json': JSON.stringify({ sections: {}, order: [] }),
  'assets/theme.css': '.a{color:red}',
  'config/settings_data.json': '{"secret":"a merchant’s whole setup"}',
});

const store = {
  storeId: 'store_1',
  theme,
  data: {
    shop: async () => ({ id: 's', name: 'S', handle: 's', domain: 'shop.test', currency: 'USD' }),
    settings: async () => ({}),
    productByHandle: async () => null, collectionByHandle: async () => null,
    pageByHandle: async () => null, blogByHandle: async () => null, articleByHandle: async () => null,
    variantsOfProduct: () => [], imagesOfProduct: () => [], productsOfCollection: () => [],
    productCountOfCollection: () => 0, image: () => null,
    redirects: async () => [], sitemapEntries: async () => [],
  },
};

const handler = new StorefrontHandler({ resolve: async () => store }, {});
const get = (path) => handler.handle({ host: 'shop.test', path, query: '', method: 'GET' });

test('an asset is served with its type and cache headers', async () => {
  const response = await get('/assets/theme.css');

  assert.equal(response.status, 200);
  assert.match(response.headers['content-type'], /^text\/css/);
  assert.equal(response.headers['cache-control'], ASSET_CACHE_CONTROL);
  assert.equal(String(response.body), '.a{color:red}');
});

test('a missing asset is a 404, not a rendered page', async () => {
  const response = await get('/assets/nope.css');
  assert.equal(response.status, 404);
});

test('a theme file outside assets is not reachable as an asset', async () => {
  // It exists in the theme and must still not be served.
  const response = await get('/config/settings_data.json');
  assert.notEqual(response.status, 200);
  assert.ok(!String(response.body).includes('a merchant’s whole setup'));
});

test('the security headers travel with an asset too', async () => {
  // `nosniff` is what makes a correct content-type worth sending.
  const response = await get('/assets/theme.css');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
});

test('a source that cannot read bytes serves nothing rather than something corrupt', async () => {
  /**
   * A PNG read through `read` is decoded as UTF-8, and every invalid byte
   * sequence becomes the same replacement character — the image that reaches
   * the browser is not the image on disk. Refusing is the honest failure.
   */
  const textOnly = {
    read: async () => 'x',
    exists: async () => true,
    list: async () => [],
    manifest: async () => new Set(),
  };

  const limited = new StorefrontHandler(
    { resolve: async () => ({ ...store, theme: textOnly }) },
    {},
  );

  const response = await limited.handle({
    host: 'shop.test', path: '/assets/theme.css', query: '', method: 'GET',
  });
  assert.equal(response.status, 404);
});

test('a versioned request is served immutably through the handler', async () => {
  const response = await handler.handle({
    host: 'shop.test', path: '/assets/theme.css', query: 'v=v_abc123', method: 'GET',
  });

  assert.equal(response.status, 200);
  assert.equal(response.headers['cache-control'], VERSIONED_CACHE_CONTROL);
  assert.equal(String(response.body), '.a{color:red}');
});

test('the version is not part of the file it names', async () => {
  // A different version of the same URL still serves the file. The version
  // exists to change the URL, not to be looked up.
  const response = await handler.handle({
    host: 'shop.test', path: '/assets/theme.css', query: 'v=anything-at-all', method: 'GET',
  });
  assert.equal(response.status, 200);
});

// ------------------------------------------------ the head the theme owns

import {
  flattenTranslations,
  localeFileFor,
} from '../../../dist/storefront/domain/index.js';
import {
  renderContentForHeader,
  withTitleFallback,
} from '../../../dist/storefront/application/index.js';

test('content_for_header emits nothing, because the theme owns the head', () => {
  /**
   * It used to emit a title, a description, Open Graph tags and JSON-LD, on the
   * stated premise that themes do not write those. The reference theme writes
   * all of them, so every page carried two of each — which search engines treat
   * as conflicting markup exactly as they treat two canonicals.
   */
  assert.equal(
    renderContentForHeader({ title: 'Hat', canonical: 'https://x.test/', shopName: 'Acme' }),
    '',
  );
});

test('a title is added only when the document has none', () => {
  const bare = withTitleFallback('<html><head></head><body>x</body></html>', 'Hat', 'Acme');
  assert.match(bare, /<title>Hat – Acme<\/title>/);

  const already = '<html><head><title>Theirs</title></head></html>';
  assert.equal(withTitleFallback(already, 'Hat', 'Acme'), already, 'untouched');
});

test('og:title is not mistaken for a title', () => {
  // Matching the bare word would conclude a theme with no title had one, which
  // is the failure this fallback exists to prevent.
  const og = '<html><head><meta property="og:title" content="x"></head></html>';
  assert.match(withTitleFallback(og, 'Hat', 'Acme'), /<title>/);
});

// ------------------------------------------------------------ translations

test('locale JSON flattens to the dotted keys a theme asks for', () => {
  const flat = flattenTranslations({
    general: { accessibility: { close: 'Close' } },
    products: { general: { next: 'Next' } },
  });

  assert.equal(flat['general.accessibility.close'], 'Close');
  assert.equal(flat['products.general.next'], 'Next');
});

test('non-string values are dropped rather than stringified', () => {
  // `[object Object]` where a sentence belongs is harder to spot than a missing
  // translation, which at least says so.
  const flat = flattenTranslations({ a: { list: [1, 2], n: 5, ok: 'yes' } });
  assert.deepEqual(Object.keys(flat), ['a.ok']);
});

test('the locale file is chosen, not merged', () => {
  const files = ['en.default.json', 'fr.json', 'de.json', 'en.default.schema.json'];

  assert.equal(localeFileFor(files, 'en'), 'en.default.json');
  assert.equal(localeFileFor(files, 'fr'), 'fr.json');
  // A regional tag falls back to its language.
  assert.equal(localeFileFor(files, 'en-GB'), 'en.default.json');
  // An unknown language still gets a page, in whatever the theme calls default.
  assert.equal(localeFileFor(files, 'ja'), 'en.default.json');
  assert.equal(localeFileFor([], 'en'), null);
});

test('schema files are never loaded as storefront wording', () => {
  /**
   * `*.schema.json` holds the EDITOR's labels for a theme's settings. Loading
   * it would put "Colour scheme" into the translation table under keys no page
   * asks for.
   */
  assert.equal(localeFileFor(['en.default.schema.json'], 'en'), null);
});

test('a photo or film packed with a theme does not say where it was made, and is not sent while nobody can tell', async () => {
  const box = (type, ...parts) => {
    const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const film = () => Buffer.concat([box('ftyp', 'isom', Buffer.alloc(4)), box('mdat', 'PICTURES'),
    box('moov', box('mvhd', 'length'), box('udta', box('loci', '+48.8583')))]);
  const photo = () => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xfe, 0, 10]), Buffer.from('+48.8583'),
    Buffer.from([0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0]), Buffer.from('PICTURES'), Buffer.from([0xff, 0xd9])]);
  const files = { 'assets/a.mp4': film, 'assets/a.MOV': film, 'assets/a.m4v': film, 'assets/a.jpg': photo };
  const noMemory = { value: () => { throw new RangeError('Array buffer allocation failed'); } };
  for (const [path, make] of Object.entries(files)) {
    for (const works of [true, false]) {
      const readBytes = async () => (works ? make() : Object.defineProperties(make(), { subarray: noMemory, readUInt16BE: noMemory }));
      const packed = new StorefrontHandler({ resolve: async () => ({ ...store, theme: { read: async () => null, exists: async () => true, list: async () => [], manifest: async () => new Set(), readBytes } }) }, {});
      const { status, headers, body, cacheKey } = await packed.handle({ host: 'shop.test', path: `/${path}`, query: 'v=1', method: 'GET' });
      assert.equal(String(body).includes('+48.8583'), false, path);
      if (works) assert.deepEqual([status, body.includes('PICTURES')], [200, true], path);
      else assert.deepEqual([status, headers['cache-control'], headers['retry-after'], cacheKey], [503, 'no-store', '5', null], path);
    }
  }
});
