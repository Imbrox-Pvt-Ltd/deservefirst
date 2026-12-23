/**
 * Storefront · tests/preview.test.mjs
 * Where the editor's preview points, and what it refuses to guess.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  previewTargetFor,
  previewUrlFor,
  storefrontOriginFor,
} from '../../../dist/storefront/domain/preview.js';
// The shared definition, so this test fails if the two ever disagree.
import { templateNameOf } from '../../../dist/storefront/domain/editor.js';
import { documentKindOf } from '../../../dist/storefront/domain/editor-documents.js';

test('fixed templates answer at their own path', () => {
  assert.equal(previewTargetFor('templates/index.json').path, '/');
  assert.equal(previewTargetFor('templates/list-collections.json').path, '/collections');
  assert.equal(previewTargetFor('templates/search.json').path, '/search');
  assert.equal(previewTargetFor('templates/cart.json').path, '/cart');
});

test('the not-found template previews at a path nothing can claim', () => {
  // Asking for something that exists would render a different template.
  const target = previewTargetFor('templates/404.json');
  assert.equal(target.path, '/does-not-exist-preview');
});

test('a record template needs a record, and says which', () => {
  const withNone = previewTargetFor('templates/product.json');
  assert.equal(withNone.path, null, 'the home page is not a product preview');
  assert.equal(withNone.needs, 'product');

  const withOne = previewTargetFor('templates/product.json', 'blue-shirt');
  assert.equal(withOne.path, '/products/blue-shirt');
  assert.equal(withOne.needs, null);
});

test('an alternate template previews as its base page type', () => {
  // `product.alternate.json` is still a product page.
  assert.equal(templateNameOf('templates/product.alternate.json'), 'product');
  assert.equal(previewTargetFor('templates/product.alternate.json', 'hat').path, '/products/hat');
});

test('liquid and json templates are the same page type', () => {
  assert.equal(templateNameOf('templates/collection.liquid'), 'collection');
  assert.equal(previewTargetFor('templates/collection.liquid', 'sale').path, '/collections/sale');
});

test('account templates are not previewable at all', () => {
  // The frame is anonymous. Rendering the sign-in page and calling it the
  // account template is the exact lie this module exists to stop.
  const target = previewTargetFor('templates/customers/account.json');
  assert.equal(target.previewable, false);
  assert.equal(target.path, null);
});

test('a template for entries is shown on the entry, or the list, it is given', () => {
  for (const path of ['templates/metaobject.json', 'templates/metaobject/recipe.json', 'templates/metaobject-list/recipe.short.liquid']) {
    assert.deepEqual(previewTargetFor(path), { path: null, needs: 'entry', previewable: true });
    assert.equal(previewTargetFor(path, '/pages/recipes/pie').path, '/pages/recipes/pie');
    // A handle alone says nothing of where the type is.
    assert.equal(previewTargetFor(path, 'pie').path, null);
  }
});

test('a JSON template in the folder for entries has sections to arrange, and in no other folder', () => {
  assert.equal(documentKindOf('templates/metaobject/recipe.json'), 'template');
  assert.equal(documentKindOf('templates/metaobject-list/recipe.short.json'), 'template');
  for (const path of ['templates/metaobject/recipe.liquid', 'templates/other/recipe.json', 'templates/metaobject/../page.json', 'templates/metaobject/a/b.json']) {
    assert.equal(documentKindOf(path), null, path);
  }
});

test('an unrecognised template is not guessed at', () => {
  const target = previewTargetFor('templates/something-new.json');
  assert.equal(target.previewable, false);
  assert.equal(target.path, null, 'falling back to the home page would look like it worked');
});

test('a connected domain wins over the platform subdomain', () => {
  assert.equal(
    storefrontOriginFor({ handle: 'acme', storefrontHost: 'stores.example', connectedDomain: 'shop.acme.com' }),
    'https://shop.acme.com',
  );
  assert.equal(
    storefrontOriginFor({ handle: 'acme', storefrontHost: 'stores.example' }),
    'https://acme.stores.example',
  );
  // Blank is not a domain.
  assert.equal(
    storefrontOriginFor({ handle: 'acme', storefrontHost: 'stores.example', connectedDomain: '   ' }),
    'https://acme.stores.example',
  );
});

test('the default port is left off', () => {
  assert.equal(
    storefrontOriginFor({ handle: 'a', storefrontHost: 's.example', scheme: 'https', port: 443 }),
    'https://a.s.example',
  );
  assert.equal(
    storefrontOriginFor({ handle: 'a', storefrontHost: 'localhost', scheme: 'http', port: 5100 }),
    'http://a.localhost:5100',
  );
});

test('the preview url carries the theme and the design-mode signal', () => {
  const url = new URL(
    previewUrlFor({ origin: 'http://demo.localhost:5100', path: '/products/hat', themeId: 'thm_1' }),
  );
  assert.equal(url.host, 'demo.localhost:5100');
  assert.equal(url.pathname, '/products/hat');
  assert.equal(url.searchParams.get('preview_theme_id'), 'thm_1');
  // Themes hide pop-ups and timers on this, which a merchant dragging a section
  // very much wants.
  assert.equal(url.searchParams.get('design_mode'), '1');
});
