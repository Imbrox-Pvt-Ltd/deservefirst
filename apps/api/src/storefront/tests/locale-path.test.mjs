/**
 * Storefront · tests/locale-path.test.mjs
 * Which language a URL asks for (**B52-005**).
 *
 * The rules worth pinning are the ones about there being ONE address for one
 * page, because they are the ones that quietly stop being true: the default
 * language must not acquire a second indexable copy under its own prefix, a
 * prefix must have one spelling, and a first segment that is not one of THIS
 * store's languages must be left alone rather than swallowed — a store with a
 * page at `/fr` would otherwise lose it the day another store publishes French.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { defaultContext } from '../../../dist/storefront/engine/context.js';
import { urlFilters } from '../../../dist/storefront/engine/filters/url.js';
import {
  alternateLocaleLinks,
  localePrefixOf,
  localeUrlFor,
  resolveLocalePath,
} from '../../../dist/storefront/domain/locale-path.js';

const BILINGUAL = { locales: ['en-US', 'fr-CA', 'de-DE'], defaultLocale: 'en-US' };
const MONOLINGUAL = { locales: ['en-US'], defaultLocale: 'en-US' };

test('an unprefixed path is the store’s own language', () => {
  const route = resolveLocalePath('/products/linen-shirt', BILINGUAL);

  assert.equal(route.locale, 'en-US');
  assert.equal(route.prefix, '');
  assert.equal(route.path, '/products/linen-shirt');
  assert.equal(route.redirectTo, null);
});

test('a published language is taken off the path before routing sees it', () => {
  const route = resolveLocalePath('/fr-ca/products/linen-shirt', BILINGUAL);

  assert.equal(route.locale, 'fr-CA');
  assert.equal(route.prefix, '/fr-ca');
  assert.equal(route.path, '/products/linen-shirt', 'routing is written for this path');
  assert.equal(route.redirectTo, null);
});

test('the prefix alone is the home page in that language', () => {
  const route = resolveLocalePath('/fr-ca', BILINGUAL);
  assert.equal(route.path, '/');
  assert.equal(route.locale, 'fr-CA');
});

test('the DEFAULT language’s own prefix redirects onto the bare path', () => {
  /**
   * The rule that stops a store's English catalogue acquiring a second
   * indexable copy at `/en-us/…`. One page, one URL — the same argument the
   * canonical-host redirect makes, one level down.
   */
  const route = resolveLocalePath('/en-us/products/linen-shirt', BILINGUAL);

  assert.equal(route.redirectTo, '/products/linen-shirt');
  assert.equal(route.prefix, '', 'nothing downstream should render a prefix for it');
});

test('a prefix has one spelling, and the other one redirects', () => {
  const route = resolveLocalePath('/FR-ca/products/linen-shirt', BILINGUAL);
  assert.equal(route.redirectTo, '/fr-ca/products/linen-shirt');
});

test('a language the store does not publish is left as part of the path', () => {
  /**
   * Not a refusal, deliberately. A first segment shaped like a tag is far more
   * likely to be a page handle than a language, and swallowing it would 404 a
   * page that exists. It also means this model introduces no new merchant-
   * visible error (§4.9.4).
   */
  const route = resolveLocalePath('/hi-in/products/linen-shirt', BILINGUAL);

  assert.equal(route.prefix, '');
  assert.equal(route.path, '/hi-in/products/linen-shirt', 'routing decides, and will 404');
  assert.equal(route.locale, 'en-US');
});

test('a store with one language has no prefixes at all', () => {
  const route = resolveLocalePath('/fr-ca/products/linen-shirt', MONOLINGUAL);
  assert.equal(route.prefix, '');
  assert.equal(route.path, '/fr-ca/products/linen-shirt');
});

test('a path that only looks like a tag is not one', () => {
  // Six letters, so it never reaches the store's list.
  assert.equal(resolveLocalePath('/assets/theme.css', BILINGUAL).path, '/assets/theme.css');
  assert.equal(resolveLocalePath('/cart/add', BILINGUAL).path, '/cart/add');
});

test('the same page in another language keeps its path', () => {
  assert.equal(localeUrlFor('/products/linen-shirt', 'fr-CA', BILINGUAL), '/fr-ca/products/linen-shirt');
  assert.equal(localeUrlFor('/products/linen-shirt', 'en-US', BILINGUAL), '/products/linen-shirt');
  assert.equal(localeUrlFor('/', 'de-DE', BILINGUAL), '/de-de/');
  assert.equal(localePrefixOf('fr-CA'), '/fr-ca');
});

test('every language is named as an alternate, with an x-default', () => {
  /**
   * What stops the French page being read as a thin copy of the English one.
   * `x-default` points at the store's own language — the answer for a reader
   * whose language the store does not publish in.
   */
  const links = alternateLocaleLinks('/products/linen-shirt', BILINGUAL, 'https://shop.test');

  assert.deepEqual(links, [
    { hreflang: 'en-US', href: 'https://shop.test/products/linen-shirt' },
    { hreflang: 'fr-CA', href: 'https://shop.test/fr-ca/products/linen-shirt' },
    { hreflang: 'de-DE', href: 'https://shop.test/de-de/products/linen-shirt' },
    { hreflang: 'x-default', href: 'https://shop.test/products/linen-shirt' },
  ]);
});

test('a store with one language emits no alternates at all', () => {
  // A single `hreflang` link pointing at itself is noise in every head on the
  // platform, and most stores publish in one language.
  assert.deepEqual(alternateLocaleLinks('/', MONOLINGUAL, 'https://shop.test'), []);
});

// --- a product scoped to a collection, in a language (B54) -------------------

const within = urlFilters.filters.find((filter) => filter.name === 'within');

test('scoping a product to a collection keeps the language at the FRONT', () => {
  /**
   * Found live, on every card of every translated collection page: the product
   * URL already carries the prefix, so the naive concatenation produced
   * `/collections/linen/fr-ca/products/linen-shirt` — a path nothing routes.
   * A link that 404s is worse than an untranslated one.
   */
  const context = defaultContext({ rootPath: '/fr-ca' });

  assert.equal(
    within.apply(context, '/fr-ca/products/linen-shirt', { positional: [{ handle: 'linen' }], named: {} }),
    '/fr-ca/collections/linen/products/linen-shirt',
  );
});

test('and behaves exactly as before for a store with one language', () => {
  const context = defaultContext();

  assert.equal(
    within.apply(context, '/products/linen-shirt', { positional: [{ handle: 'linen' }], named: {} }),
    '/collections/linen/products/linen-shirt',
  );
});
