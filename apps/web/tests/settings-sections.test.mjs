/**
 * Web · tests/settings-sections.test.mjs
 * A settings row opens something, and General shows what the store can use.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { SETTINGS_NAV, TIME_ZONES } from '../../../packages/contracts/dist/index.js';
import { act, all, api, element, mount, one, source } from './mount.mjs';

const { availableSettings, hiddenSettingsSections, isSettingsSection } = source('lib/settings-sections.ts');
const { countryChoices, localChoices, zoneChoices } = source('lib/local-choices.ts');

const BLOG = new Set(['auth', 'content', 'files', 'storefront', 'platform']);
const setting = (moduleId, key, group = 'general') => ({ moduleId, key, group, section: 'x', label: key, kind: 'text' });
const declared = [
  setting('catalog', 'defaultWeightUnit'), setting('inventory', 'allowNegativeStock'),
  setting('customers', 'requireDoubleOptIn', 'customer_accounts'), setting('core', 'ours'),
];

let unmount = async () => {};
afterEach(() => unmount());

test('a blog-only store has no row without a screen, and no stock or weight options', () => {
  const fields = availableSettings(declared, BLOG);
  assert.deepEqual(fields.map((field) => field.key), ['ours']);
  const hidden = hiddenSettingsSections(fields, BLOG, 'o1');
  const shown = SETTINGS_NAV.map((row) => row.id).filter((id) => !hidden.includes(id));
  assert.deepEqual(shown, ['general', 'domains', 'customer_events', 'notifications', 'custom_data', 'languages', 'privacy', 'policies']);
  for (const gone of ['plan']) assert.equal(isSettingsSection(gone, hidden), false);
});

test('a section appears once a module the store has puts a field in it', () => {
  const available = new Set([...BLOG, 'customers']);
  const hidden = hiddenSettingsSections(availableSettings(declared, available), available, 'o1');
  assert.equal(isSettingsSection('customer_accounts', hidden), true);
});

test('the organization is offered to a seat that may open it, and to no other', () => {
  assert.equal(hiddenSettingsSections([], BLOG, 'o1').includes('organization-details'), false);
  assert.equal(hiddenSettingsSections([], BLOG, null).includes('organization-details'), true);
});

test('zones carry today’s offset and the reader’s words, west to east', () => {
  const zones = ['Asia/Kolkata', 'Europe/Paris', 'America/Los_Angeles', 'UTC'].map((value) => ({ value, label: value }));
  assert.deepEqual(zoneChoices(zones, 'fr-CA', new Date('2026-07-01T00:00:00Z')).map((zone) => zone.label.slice(0, 17)), [
    '(GMT-07:00) Los A', '(GMT+00:00) UTC', '(GMT+02:00) Paris', '(GMT+05:30) Kolka',
  ]);
  assert.match(zoneChoices(zones, 'fr-CA')[0].label, /heure du Pacifique/);
});

test('languages, currencies and countries are named in the reader’s language', () => {
  const pick = (value) => [{ value, label: 'English words' }];
  const { locales, currencies, countries } = localChoices({
    defaultLocale: 'en',
    choices: { timeZones: [], locales: pick('fr-FR'), currencies: pick('EUR'), countries: pick('DE') },
  }, 'fr-CA');
  assert.deepEqual(locales.map((entry) => entry.label), ['Anglais', 'Français (France)']);
  assert.deepEqual([currencies[0].label, countries[0].label], ['Euro (EUR)', 'Allemagne']);
});

test('countries follow the order of their names', () => {
  const codes = ['ES', 'DE', 'US'].map((value) => ({ value, label: value }));
  const said = (locale) => countryChoices(codes, locale).map((entry) => entry.label);
  assert.deepEqual(said('fr-CA'), ['Allemagne', 'Espagne', 'États-Unis']);
  assert.deepEqual(said('en'), ['Germany', 'Spain', 'United States']);
});

test('a zone is found by typing a city without its accents, and picked', async () => {
  const { TimeZoneField } = source('components/TimeZoneField.tsx');
  const picked = [];
  api(() => null);
  unmount = await mount(element(TimeZoneField, {
    label: 'zone', helpText: '', value: 'UTC', disabled: false,
    zones: zoneChoices(TIME_ZONES, 'en'), onChange: (zone) => picked.push(zone),
  }));
  assert.ok(one('Select').options.length > 400);
  await act(() => one('TextField').onChange('sao paulo'));
  assert.equal(all('Button').length, 1);
  await act(() => all('Button')[0].onClick());
  assert.deepEqual(picked, ['America/Sao_Paulo']);
  await act(() => one('TextField').onChange('nowhere at all'));
  assert.equal(all('Button').length, 0);
  assert.ok(all('Text').some((text) => String(text.children).startsWith('settings.general.timezone.search.none')));
});
