/**
 * Web · tests/settings-french.test.mjs
 * Settings and content types speak the reader's language, all of it.
 *
 * The translator here marks what it translated, so anything drawn unmarked that
 * is not the store's own data was written into the code in English.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { act, all, api, element, mount, source } from './mount.mjs';

/** A French word is drawn in guillemets. Whatever is drawn without them is not one. */
const say = (key, params) => (key in FR ? `«${params ? key + JSON.stringify(params) : key}»` : key);
createRequire(import.meta.url)('@deservefirst/ui').useTranslate = () => say;

const POLICIES = ['refund', 'privacy', 'terms_of_service', 'shipping', 'subscription', 'contact'];
const definition = {
  id: 'd1', type: 'datum', name: 'Datum', version: 1, displayNameKey: 'datum',
  fields: [{ key: 'datum', name: 'Datum', type: 'single_line_text', required: true, description: null }],
};
const seo = {
  title: null, description: null, canonicalUrl: null, noIndex: false, noFollow: false,
  preview: { url: 'https://datum.test', title: 'Datum', description: '', warnings: [] },
};

const screens = {
  'new definition': ['CreateForm', { kind: 'metaobject-definition' }],
  entry: ['MetaobjectEntryForm', { definition }],
  'custom data': ['CustomDataSettings', { definitionCount: 2 }],
  domains: ['DomainSettings', { domains: [], platformHost: 'datum.test' }],
  policies: ['PolicySettings', {
    canManage: true,
    policies: POLICIES.map((policyType) => ({
      policyType, title: 'English title', purpose: 'English purpose', handle: 'datum', body: '', published: false, version: 1,
    })),
  }],
  'search listing': ['SeoEditorPanel', { seo, untitled: 'datum' }],
};

const PARTS = ['label', 'title', 'helpText', 'placeholder', 'children', 'content'];
const strings = (value) => {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(strings);
  return [];
};
const drawn = () =>
  ['Page', 'TextField', 'Select', 'Checkbox', 'Text', 'Button', 'Badge', 'Banner', 'SettingsCard', 'Link']
    .flatMap((name) => all(name))
    .flatMap((props) => [
      ...PARTS.flatMap((part) => strings(props[part])),
      ...[props.primaryAction, ...(props.secondaryActions ?? [])].flatMap((action) => strings(action?.content)),
    ]);

let unmount = async () => {};
afterEach(() => unmount());

for (const [name, [file, props]] of Object.entries(screens)) {
  test(`${name}: every word drawn has a French entry`, async () => {
    api(() => null);
    unmount = await mount(element(source(`components/${file}.tsx`)[file], { handle: 'shop', ...props }));
    await act(() => {});
    const english = drawn()
      .filter((words) => /[a-z]{3}/i.test(words) && !words.includes('«') && !/datum|^\/policies\/$|^shop\./i.test(words));
    assert.deepEqual([...new Set(english)], []);
  });
}

test('every setting a module declares has its words in both languages', () => {
  const root = new URL('../../api/src/', import.meta.url);
  const manifests = readdirSync(root, { recursive: true }).filter((path) => path.endsWith('.manifest.ts'));
  const keys = manifests.flatMap((path) => {
    const text = readFileSync(new URL(path, root), 'utf8');
    const settings = /\n  settings: \[([\s\S]*?)\n  \],/.exec(text)?.[1] ?? '';
    return [...settings.matchAll(/key: '(\w+)'/g)].map(([, key]) => key);
  });
  assert.ok(keys.length >= 8, `${keys.length} settings`);
  const missing = keys.filter((key) => !(`settings.field.${key}.label` in FR && `settings.field.${key}.label` in EN));
  assert.deepEqual(missing, []);
});
