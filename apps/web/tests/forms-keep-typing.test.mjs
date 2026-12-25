/**
 * Web · tests/forms-keep-typing.test.mjs
 * Settings and content forms keep what was typed: when a save fails, when a
 * neighbouring card saves, and until somebody agrees to leave it behind.
 *
 * `lost` below is the failure that used to hurt most: the action itself never
 * comes back, which rejects inside the form and took the whole screen away.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { NEW_CONTENT_TYPE } from '@deservefirst/contracts';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, toasts } from './mount.mjs';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');

const fields = [{ key: 'title', name: 'Title', type: 'single_line_text', required: true, description: null }];
const definition = { id: 'd1', type: 'author', name: 'Before', version: 1, displayNameKey: 'title', fields, hiddenFields: [], settings: NEW_CONTENT_TYPE };
const profile = {
  name: 'Before', contactEmail: 'a@b.test', contactPhone: '', timeZone: 'UTC', defaultLocale: 'en',
  baseCurrency: 'USD', locales: ['en'],
  address: { line1: 'Old street', line2: null, city: null, province: null, postalCode: null, countryCode: null },
  choices: { timeZones: [], locales: [], currencies: [], countries: [] },
};
const policy = (policyType) => ({
  id: policyType, policyType, title: policyType, handle: policyType, body: 'Before', published: false, purpose: '', version: 1,
});
const place = (id) => ({
  id, name: 'Before', address: 'Before', countryCode: 'US', fulfilsOrders: true, archivedAt: null, version: 1,
});

const preferences = { homeTitle: 'Before', homeDescription: '', socialImage: null, version: 1 };
/** The card stands on this page, whose bar saves it. */
const preferencesPage = (access) =>
  element(source('components/OnlineStorePreferences.tsx').OnlineStorePreferences, { handle: 'shop', preferences, images: [], access });

/** Each form: how to open it, the field typed in, its Save, and the actions it saves with. */
const forms = {
  preferences: {
    file: 'OnlineStorePreferences', props: { preferences, images: [] },
    field: 'preferences.home.title', save: 'bar', actions: 'online-store-preferences',
  },
  'store access message': {
    file: 'StoreAccess', props: { access: { state: 'open', hasPassword: false, message: null, version: 1 } },
    field: 'access.message.label', save: 'bar', actions: 'store-access', on: preferencesPage,
  },
  'store access password': {
    file: 'StoreAccess', props: { access: { state: 'private', hasPassword: true, message: 'Soon', version: 1 } },
    field: 'access.password.change', save: 'bar', actions: 'store-access', on: preferencesPage,
  },
  'store contact details': {
    file: 'StoreProfileSettings', name: 'StoreContactDetails', props: { profile, canManage: true },
    field: 'settings.general.name', save: 'bar', actions: 'store-identity',
  },
  'store address': {
    file: 'StoreProfileSettings', props: { profile, canManage: true },
    before: () => openAddress(),
    field: 'settings.general.address.line1', save: 'settings.general.save', actions: 'store-identity',
  },
  policies: {
    file: 'PolicySettings', props: { policies: [policy('refund')], canManage: true },
    before: () => press('settings.policies.write'),
    field: 'settings.policies.bodyLabel {"policy":"refund"}', save: 'settings.policies.save', actions: 'policies',
  },
  'metaobject definition': {
    file: 'MetaobjectDefinitionDetail', props: { definition, total: 0, contentTypes: [], canDefine: true, canPublish: true, reach: 'live' },
    field: 'metaobjects.column.name', save: 'bar', actions: 'custom-fields',
  },
  'new metaobject definition': {
    file: 'content-types/NewTypeForm', props: { contentTypes: [] },
    field: (props) => props === all('TextField')[0], also: (props) => props.label === 'metaobject.field.name', save: 'bar', actions: 'custom-fields',
  },
  locations: {
    file: 'LocationSettings', props: { locations: [place('l1')], countries: [], canManage: true },
    before: () => press('locations.edit'),
    field: 'locations.field.name', save: 'locations.save', actions: 'locations',
  },
  domains: {
    file: 'DomainSettings', props: { domains: [], platformHost: 'shop.test' },
    before: () => act(() => one('SettingsCard').actions.props.onClick()),
    field: 'domains.field.domain', save: 'domains.connect', actions: 'domains',
  },
  webhooks: {
    file: 'WebhookSettings', props: { subscriptions: [], deliveries: [], eventTypes: [{ type: 'a.b', label: 'A thing happened', description: null, moduleId: 'a' }], canManage: true },
    field: 'webhooks.field.url', save: 'webhooks.add.action', actions: 'webhook-registration',
  },
  redirects: {
    file: 'RedirectList', props: { redirects: [] },
    before: () => press('redirect.form.submit'),
    field: 'redirect.form.from', also: 'redirect.form.to', save: 'redirect.edit.submit', actions: 'redirects',
  },
};

const openAddress = () => act(() => one('SettingsRow', (props) => props.onPress).onPress());
const named = (want) => (label) => (want instanceof RegExp ? want.test(label) : want === label);
const field = (want) =>
  one(all('RichTextEditor').length > 0 ? 'RichTextEditor' : 'TextField', (props) => (typeof want === 'function' ? want(props) : named(want)(props.label)));
/** Every button on the screen, wherever the kit draws it. */
const buttons = () => [
  ...all('Modal').flatMap((props) => (props.open ? [props.primaryAction] : [])),
  ...all('Page').map((props) => props.primaryAction),
  ...all('Button').map((props) => ({ content: props.children, onAction: props.onClick, disabled: props.disabled })),
].filter(Boolean);
const press = (want) =>
  act(() => {
    const found = buttons().filter((button) => button.content && named(want)(button.content) && !button.disabled);
    assert.ok(found.length > 0, `no ${want} among ${buttons().map((button) => button.content)}`);
    return found[0].onAction();
  });
/** A `<form>` is a real element here, so its handler is read where React keeps it. */
const submit = () => {
  const below = (node) => node.childNodes.flatMap((child) => [child, ...below(child)]);
  const form = below(document.body).find((node) => node.nodeName === 'FORM');
  const kept = Object.keys(form).find((key) => key.startsWith('__reactProps'));
  return act(() => form[kept].onSubmit({ preventDefault() {} }));
};
const said = () => all('Banner').flatMap((props) => [props.title, props.children, ...all('Text').map((text) => text.children)]).join(' | ');
const question = () => all('Modal', (props) => props.open && props.title === 'platform.leave.title');

let unmount = async () => {};
let mend = () => {};
afterEach(async () => {
  await unmount();
  mend();
});

const open = async (form) => {
  api(({ path }) => (path.includes('translations') ? null : profile));
  const Screen = source(`components/${form.file}.tsx`)[form.name ?? form.file.split('/').at(-1)];
  const screen = element(Screen, { handle: 'shop', ...form.props });
  unmount = await mount(element(UnsavedGuardProvider, null, form.on ? form.on(screen) : screen));
  await form.before?.();
};

/** Every action of a file stops coming back, as when the connection drops. */
const lost = (file) => {
  const actions = source(`app/actions/${file}.ts`);
  const kept = { ...actions };
  for (const name of Object.keys(kept)) {
    if (typeof kept[name] === 'function') actions[name] = async () => { throw new TypeError('Failed to fetch'); };
  }
  mend = () => Object.assign(actions, kept);
};

for (const [name, form] of Object.entries(forms)) {
  test(`${name}: a save that never comes back keeps the typing and says so`, async () => {
    await open(form);
    await act(() => field(form.field).onChange('Typed'));
    if (form.also) await act(() => field(form.also).onChange('Typed'));
    lost(form.actions);
    if (form.save === 'submit') await submit();
    else if (form.save === 'form') await act(() => one('Page').primaryAction.onAction());
    else if (form.save === 'bar') await act(() => one('ContextualSaveBar').saveAction.onAction());
    else await press(form.save);
    assert.equal(field(form.field).value, 'Typed');
    assert.ok(said().includes('cms.save.unreachable'), said());
  });

  test(`${name}: leaving asks while something is unsaved, and only then`, async () => {
    await open(form);
    const warned = () => window.emit('beforeunload').event.defaultPrevented;
    assert.equal(warned(), false);
    await act(() => field(form.field).onChange('Typed'));
    assert.equal(warned(), true);
  });
}

test('preferences: one bar saves and discards both cards, and says Saved only when both were taken', async () => {
  const bar = () => all('ContextualSaveBar')[0];
  const type = async () => {
    await act(() => field('access.message.label').onChange('Soon'));
    await act(() => field('preferences.home.title').onChange('Typed'));
  };
  await open(forms['store access message']);
  await type();
  await act(() => bar().discardAction.onAction());
  assert.equal(field('access.message.label').value, '');
  assert.equal(field('preferences.home.title').value, 'Before');
  assert.equal(bar(), undefined);

  await type();
  toasts.length = 0;
  asked.length = 0;
  api(({ path }) => {
    if (path.includes('access')) throw refuse(422, { code: 'validation_failed', reason: 'access.refused' });
    return {};
  });
  await act(() => bar().saveAction.onAction());
  assert.equal(asked.filter(({ method }) => method && method !== 'GET').length, 2, 'both are sent');
  assert.ok(said().includes('access.refused'), said());
  assert.deepEqual(toasts, []);
  assert.equal(field('access.message.label').value, 'Soon');
  api(() => ({}));
  // Enter in the card's own field saves the page too.
  await submit();
  assert.deepEqual(toasts, ['state.saved']);
});

test('store access: a failed opening closes its question, says why and stays private', async () => {
  await open(forms['store access password']);
  await act(() => field('access.password.change').onChange('Typed'));
  await press('access.open');
  lost('store-access');
  await act(() => all('Modal', (props) => props.title === 'access.confirm.open.title')[0].primaryAction.onAction());
  assert.equal(all('Modal', (props) => props.open && props.title.startsWith('access.')).length, 0);
  assert.ok(said().includes('cms.save.unreachable'), said());
  assert.equal(field('access.password.change').value, 'Typed');
});

test('store access: a password is never there again on a later visit, nor offered to be filled in', async () => {
  await open(forms['store access password']);
  await act(() => field('access.password.change').onChange('Typed'));
  await unmount();
  await open(forms['store access password']);
  const shown = field('access.password.change');
  assert.deepEqual([shown.value, shown.type, shown.autoComplete], ['', 'password', 'new-password']);
  for (const file of ['components/StoreAccess.tsx', 'components/platform/use-form-work.ts', 'components/platform/UnsavedGuard.tsx']) {
    assert.doesNotMatch(readFileSync(new URL(`../${file}`, import.meta.url), 'utf8'), /(local|session)Storage|indexedDB/);
  }
});

test('the contact page and the address dialog each send what was changed, and nothing else', async () => {
  let sent;
  const listen = () => api(({ body }) => { sent = body; return { ...profile, ...body }; });
  await open(forms['store contact details']);
  await act(() => field('settings.general.phone').onChange('123'));
  listen();
  await act(() => one('ContextualSaveBar').saveAction.onAction());
  assert.deepEqual(sent, { contactPhone: '123' });
  assert.equal(all('ContextualSaveBar').length, 0);
  assert.equal(field('settings.general.phone').value, '123');
  await unmount();

  await open(forms['store address']);
  await act(() => field('settings.general.address.line1').onChange('New street'));
  assert.equal(one('Modal', (props) => props.title === 'settings.general.address').holdsWork, true, 'a stray click does not lose it');
  listen();
  await press('settings.general.save');
  assert.deepEqual(sent, { address: { ...profile.address, line1: 'New street' } });
  assert.equal(all('Modal', (props) => props.title === 'settings.general.address').length, 0, 'saved, so closed');
  assert.equal(one('SettingsRow', (props) => props.onPress).line, 'New street');
});

test('who may only read sees the address and no way to change it', async () => {
  await open({ ...forms['store address'], props: { profile, canManage: false } });
  assert.equal(field('settings.general.address.line1').disabled, true);
  assert.equal(one('Modal', (props) => props.title === 'settings.general.address').primaryAction, undefined);
});

test('closing a policy and opening another keeps both texts, and leaving still asks', async () => {
  await open({ ...forms.policies, props: { policies: [policy('refund'), policy('privacy')], canManage: true } });
  const refund = 'settings.policies.bodyLabel {"policy":"refund"}';
  await act(() => field(refund).onChange('Typed'));
  await press('settings.policies.write');
  assert.equal(field(refund).value, 'Typed');
  assert.equal(window.emit('beforeunload').event.defaultPrevented, true);
});

test('translations: another language can be read without losing the first', async () => {
  const { TranslationsEditorPanel } = source('components/TranslationsEditorPanel.tsx');
  const words = (locale) => ({
    locale, locales: ['en', 'fr', 'de'], translatable: ['fr', 'de'],
    entries: [{ field: 'title', source: 'Before', value: '', outdated: false }],
  });
  api(() => null);
  unmount = await mount(element(UnsavedGuardProvider, null, element(TranslationsEditorPanel, {
    translations: words('fr'), labelFor: (name) => name,
    read: async (locale) => ({ ok: true, data: words(locale) }), save: async () => ({ ok: false }),
  })));
  const panel = () => one('TranslationsPanel');
  await act(() => panel().onChange('title', 'Avant'));
  await act(() => panel().onLocaleChange('de'));
  assert.equal(panel().entries[0].value, '');
  assert.equal(window.emit('beforeunload').event.defaultPrevented, true);
  await act(() => panel().onLocaleChange('fr'));
  assert.equal(panel().entries[0].value, 'Avant');
});

test('translations: a language is named in the words of the reader', () => {
  const { languageNames } = source('lib/local-choices.ts');
  assert.equal(languageNames('fr-CA')['en-US'], 'anglais (États-Unis)');
  assert.equal(languageNames('en')['en-US'], 'English (United States)');
});

test('a form that goes clean does not speak for the one beside it', async () => {
  const { useUnsavedChanges } = source('components/platform/UnsavedGuard.tsx');
  const Form = ({ dirty }) => { useUnsavedChanges(dirty); return null; };
  api(() => null);
  unmount = await mount(element(UnsavedGuardProvider, null, element(Form, { dirty: true }), element(Form, { dirty: false })));
  assert.equal(window.emit('beforeunload').event.defaultPrevented, true);
});

test('a refused leave asks first and does not move', async () => {
  await open(forms['metaobject definition']);
  await act(() => field('metaobjects.column.name').onChange('Typed'));
  await act(() => one('Page').backAction.onAction());
  assert.equal(question().length, 1);
  assert.deepEqual(navigations, []);
  await act(() => question()[0].primaryAction.onAction());
  assert.deepEqual(navigations, ['push /store/shop/content/metaobjects']);
});
