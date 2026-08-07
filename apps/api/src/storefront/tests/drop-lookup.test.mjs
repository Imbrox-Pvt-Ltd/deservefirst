/**
 * Storefront · tests/drop-lookup.test.mjs
 * How the ENGINE finds a property on a drop, which is not how JavaScript does.
 *
 * Every test here goes through a real render rather than reading the drop
 * directly, and that is the entire point. Both bugs this file pins passed a
 * direct read and failed through Liquid: liquidjs resolves a property with
 * `getOwnPropertyDescriptor` and stops when there is no descriptor, so a getter
 * that only exists inside a Proxy's `get` trap is never called.
 *
 * A test that reads `drop.thing` proves nothing about a theme.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import test from 'node:test';

import { createDropContext } from '../../../dist/storefront/domain/drops/define.js';
import { shopDrop } from '../../../dist/storefront/domain/drops/global.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const SHOP = { id: 's', name: 'REAL-NAME', handle: 's', domain: 's.test', currency: 'USD' };

async function render(template, { aliases, onMissingProperty } = {}) {
  const context = createDropContext({
    currency: 'USD',
    locale: 'en',
    baseUrl: 'http://x',
    load: {},
    ...(aliases ? { propertyAliases: aliases } : {}),
    ...(onMissingProperty ? { onMissingProperty } : {}),
  });
  const source = new InMemoryThemeSource({ 'snippets/x.liquid': template });
  const engine = createThemeEngine(defaultContext({}), {
    source,
    globals: { shop: shopDrop(SHOP, context) },
  });
  return engine.renderFile('snippets/x.liquid', {});
}

test('a declared property renders', async () => {
  assert.equal(await render('[{{ shop.name }}]'), '[REAL-NAME]');
});

test('a foreign name resolves to ours THROUGH the engine', async () => {
  /**
   * The compatibility layer's whole job. It was implemented inside a Proxy
   * `get` trap, which liquidjs never calls — so a theme written for another
   * platform read the foreign name, found nothing, and rendered empty: exactly
   * the failure `config/theme-compat.json` exists to prevent.
   */
  const html = await render('[{{ shop.alias_for_name }}]', {
    aliases: { 'shop.alias_for_name': 'name' },
  });
  assert.equal(html, '[REAL-NAME]');
});

test('an alias never shadows a property we declare ourselves', async () => {
  const html = await render('[{{ shop.name }}]', { aliases: { 'shop.name': 'handle' } });
  assert.equal(html, '[REAL-NAME]', 'ours must win');
});

test('an alias pointing at nothing is simply absent', async () => {
  const html = await render('[{{ shop.foreign }}]', { aliases: { 'shop.foreign': 'no_such_property' } });
  assert.equal(html, '[]');
});

test('the audit reports a property read through the engine', async () => {
  /**
   * It reported nothing, ever, for the same reason: it hung off the `get`
   * trap. Every "no gaps" reading it produced was that silence.
   */
  const seen = [];
  await render('[{{ shop.zzz_missing }}]', {
    onMissingProperty: (drop, property) => seen.push(`${drop}.${property}`),
  });
  assert.deepEqual(seen, ['shop.zzz_missing']);
});

test('the audit stays quiet about properties we do provide', async () => {
  const seen = [];
  await render('[{{ shop.name }}][{{ shop.currency }}]', {
    onMissingProperty: (drop, property) => seen.push(`${drop}.${property}`),
  });
  assert.deepEqual(seen, [], seen.join(', '));
});

test('the audit stays quiet about a resolved alias', async () => {
  // A foreign name we answer is not a gap.
  const seen = [];
  const html = await render('[{{ shop.alias_for_name }}]', {
    aliases: { 'shop.alias_for_name': 'name' },
    onMissingProperty: (drop, property) => seen.push(`${drop}.${property}`),
  });
  assert.equal(html, '[REAL-NAME]');
  assert.deepEqual(seen, [], seen.join(', '));
});

test('the engine’s own probes are not reported as gaps', async () => {
  // liquidjs asks every value for `then`, `toLiquid` and friends. Reporting
  // those would bury the real misses under one entry per drop per render.
  const seen = [];
  await render('[{{ shop.name }}]', {
    onMissingProperty: (drop, property) => seen.push(`${drop}.${property}`),
  });
  assert.ok(!seen.some((entry) => /\.(then|toLiquid|toJSON)$/.test(entry)), seen.join(', '));
});

test('a foreign spelling does not appear twice when iterating', async () => {
  // Enumerable aliases would make `{% for %}` over a drop list the same value
  // under two names.
  const html = await render('{% for pair in shop %}{{ pair[0] }},{% endfor %}', {
    aliases: { 'shop.alias_for_name': 'name' },
  });
  assert.ok(!html.includes('alias_for_name'), html);
});
