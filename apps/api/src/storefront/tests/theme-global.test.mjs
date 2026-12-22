/**
 * Storefront · tests/theme-global.test.mjs
 * The window object a theme written elsewhere expects.
 *
 * What is ABSENT is tested as carefully as what is present: this script goes
 * into the head of every storefront page, and the difference between answering
 * a theme and publishing a merchant's details to a third party is one key.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import {
  renderThemeGlobal,
  themeGlobalValues,
} from '../../../dist/storefront/domain/theme-global.js';

const FACTS = { designMode: false, root: '/', currency: 'USD', locale: 'en' };
const ALL = ['designMode', 'visualPreviewMode', 'routes', 'currency', 'locale', 'loadFeatures'];
const declared = (answers = ALL) => ({ name: 'TestGlobal', answers });

test('nothing is emitted when the data file names no global', () => {
  // Removing the entry removes the behaviour — that file is the only switch.
  assert.equal(renderThemeGlobal(null, FACTS), '');
});

test('only what the data file admits to answering is published', () => {
  /**
   * The answers list is the contract. A value that exists in code but is not
   * listed must not reach the page, or the file stops describing what we do.
   */
  const html = renderThemeGlobal(declared(['designMode']), FACTS);
  assert.match(html, /designMode/);
  assert.ok(!html.includes('currency'), html);
  assert.ok(!html.includes('routes'), html);
});

test('the shop domain is never published, whatever is asked for', () => {
  /**
   * The reference theme reads it for exactly one purpose: to POST the shop,
   * theme name and version to a third-party endpoint. Answering it would turn
   * this compatibility layer into somebody else's telemetry.
   */
  const html = renderThemeGlobal(declared([...ALL, 'shop', 'Products', 'ModelViewerUI']), FACTS);
  assert.ok(!/\bshop\b/.test(html), html);
  assert.ok(!html.includes('Products'), html);
  assert.ok(!html.includes('ModelViewerUI'), html);
});

test('design mode is true only inside the editor', () => {
  assert.match(renderThemeGlobal(declared(), { ...FACTS, designMode: true }), /"designMode":true/);
  assert.match(renderThemeGlobal(declared(), FACTS), /"designMode":false/);
});

test('the rate is 1, because prices are already in that currency', () => {
  // A theme multiplying by this must not move the numbers on the page.
  const values = themeGlobalValues({ ...FACTS, currency: 'GBP' });
  assert.deepEqual(values.currency, { active: 'GBP', rate: 1 });
});

test('an existing object is extended, not replaced', () => {
  // An app or a merchant's snippet may have defined it first.
  const html = renderThemeGlobal(declared(), FACTS);
  assert.match(html, /window\["TestGlobal"\]\s*\|\|\s*\{\}/);
});

test('loadFeatures refuses in the shape the caller expects', () => {
  /**
   * Its contract is `onLoad(error)`. Answering with an error is a truthful
   * reply — the theme then skips the feature — where saying nothing made it
   * throw. Executed here rather than pattern-matched, because the assertion is
   * about behaviour.
   */
  const html = renderThemeGlobal(declared(), FACTS);
  const body = /<script[^>]*>([\s\S]*)<\/script>/.exec(html)[1];

  const window = {};
  new Function('window', body)(window);

  let received = 'not called';
  window.TestGlobal.loadFeatures([{ name: 'model-viewer-ui', onLoad: (e) => (received = e) }]);
  assert.ok(received instanceof Error, String(received));

  // A caller that passes no entries must not throw either.
  assert.doesNotThrow(() => window.TestGlobal.loadFeatures());
});

test('a closing script tag in a value cannot end the tag', () => {
  // The HTML parser runs first and does not know it is inside a string.
  const html = renderThemeGlobal(declared(), { ...FACTS, currency: '</script><img onerror=x>' });
  assert.ok(!html.includes('</script><img'), html);
  assert.equal((html.match(/<\/script>/g) ?? []).length, 1);
});

test('a name that is not a safe identifier is refused', () => {
  // The name comes from a config file; it must not become an injection point.
  assert.equal(renderThemeGlobal({ name: '', answers: ALL }, FACTS), '');
});

test('the nonce is carried, so a CSP that forbids inline script still allows it', () => {
  const nonce = 'abcdefghijklmnopqrstuv';
  assert.match(renderThemeGlobal(declared(), FACTS, nonce), new RegExp(`<script nonce="${nonce}">`));
  assert.match(renderThemeGlobal(declared(), FACTS, 'abc123'), /^<script>/);
  assert.match(renderThemeGlobal(declared(), FACTS), /^<script>/);
});
