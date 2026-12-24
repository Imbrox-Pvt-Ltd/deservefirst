/**
 * Web · tests/languages.test.mjs
 * The languages of a store: adding, removing, and changing the default.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const { LanguageSettings } = source('components/LanguageSettings.tsx');
const names = { en: 'English', fr: 'French', de: 'German' };
const profile = {
  locales: ['en', 'fr'], defaultLocale: 'en',
  choices: { locales: Object.entries(names).map(([value, label]) => ({ value, label })) },
};
let leave = async () => {};
afterEach(() => leave());
const open = async (more = {}) => {
  asked.length = 0;
  api(({ body }) => ({ ...profile, ...body }));
  leave = await mount(element(LanguageSettings, { handle: 'shop', profile, canManage: true, ...more }));
};
const dialog = () => all('Modal', (props) => props.open)[0];
/** The buttons of a row are handed to it, not drawn: [make default, remove]. */
const actions = (row) => row.end.props.children[1]?.props.children;

test('the default comes first and has no actions; a new language is sent with the others', async () => {
  await open();
  const [first, second] = all('SettingsRow');
  assert.equal(first.name, 'English');
  assert.equal(actions(first), undefined);
  assert.equal(actions(second).length, 2);
  await act(() => one('SettingsCard').actions.props.onClick());
  await act(() => dialog().primaryAction.onAction());
  assert.deepEqual(asked.at(-1).body, { locales: ['en', 'fr', 'de'] });
  assert.equal(all('SettingsRow').length, 3);
});

test('removing asks first; a new default keeps the former one published', async () => {
  await open();
  await act(() => actions(all('SettingsRow')[1])[1].props.onClick());
  assert.equal(asked.length, 0);
  assert.equal(dialog().destructive, true);
  await act(() => dialog().secondaryAction.onAction());
  await act(() => actions(all('SettingsRow')[1])[0].props.onClick());
  await act(() => dialog().primaryAction.onAction());
  assert.deepEqual(asked.at(-1).body, { defaultLocale: 'fr', locales: ['en', 'fr'] });
  // The one without actions is the default now.
  assert.deepEqual(all('SettingsRow').filter((row) => !actions(row)).map(({ name }) => name), ['French']);
});

test('somebody who may only read gets the list and nothing to press', async () => {
  await open({ canManage: false });
  assert.equal(one('SettingsCard').actions, undefined);
  assert.ok(all('SettingsRow').every((row) => !actions(row)));
});
