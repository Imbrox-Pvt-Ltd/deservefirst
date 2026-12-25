/**
 * Web · tests/notifications.test.mjs
 * The emails a store sends: which page is whose, what is switched, who is told,
 * and that the words of an email stay on the screen when they are refused.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, given, mount, navigations, one, refuse, source, text } from './mount.mjs';
import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';

const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { NotificationSettings } = source('components/NotificationSettings.tsx');
const { EmailTemplateEditor } = source('components/EmailTemplateEditor.tsx');
const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));
let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; navigations.length = 0; });
const show = async (screen) => { leave = await mount(element(UnsavedGuardProvider, null, screen)); await settle(); };
const press = async (act_) => { await act(act_); await settle(); };
const SETTINGS = '/store/shop/settings/notifications';

const ann = { userId: 'ann', email: 'ann@shop.test', name: 'Ann', confirmed: true };
const bob = { userId: 'bob', email: 'bob@shop.test', name: null, confirmed: false };
const overview = {
  notifications: [
    { name: 'contact_message', audience: 'staff', enabled: true, changed: true },
    { name: 'contact_messages_summary', audience: 'staff', enabled: null, changed: false },
  ],
  mainRecipient: { email: 'hello@shop.test', from: 'store', confirmed: true }, recipients: [ann], candidates: [bob], mayChoose: true, maxRecipients: 10,
};
const settings = (view, more = {}) => element(NotificationSettings, {
  handle: 'shop', subscriptions: [], deliveries: [], eventTypes: [], canManage: true, canManageSettings: true, profile: null,
  view: { page: null, overview, canRead: true, ...view }, ...more,
});
/** The dialog that is open; the guard against leaving has one of its own, closed. */
const question = () => one('Modal', ({ open }) => open);
const rows = () => all('SettingsRow').filter(({ href }) => href).map(({ href }) => href);

test('the first page leads to what this person may open and this store has', async () => {
  const [customer, staff, webhooks] = ['customer', 'staff', 'webhooks'].map((page) => `${SETTINGS}/${page}`);
  for (const [view, more, wanted] of [
    [{}, {}, [customer, staff, webhooks]],
    [{}, { canManage: false }, [customer, staff]],
    [{ overview: null }, {}, [customer, webhooks]],
    [{ overview: null, canRead: false }, {}, [webhooks]],
  ]) {
    await show(settings(view, more));
    assert.deepEqual(rows(), wanted);
    await leave();
  }
  leave = async () => {};
});

test('staff: a switch where there is one, and every email leads to its words', async () => {
  api(() => ({}));
  await show(settings({ page: 'staff' }));
  assert.deepEqual(rows(), ['contact_message', 'contact_messages_summary'].map((name) => `/store/shop/email_templates/${name}/edit`));
  const [first, second] = all('SettingsRow');
  assert.equal(second.control, undefined);
  assert.equal(first.control.props.checked, true);
  await press(() => first.control.props.onChange(false));
  assert.deepEqual([asked[0].path, asked[0].method], ['/storefront/notifications/contact_message', 'PATCH']);
  assert.equal(all('SettingsRow')[0].control.props.checked, false);
});

test('a switch that is refused stays where it was, and the reason is said', async () => {
  api(() => { throw refuse(403, { reason: 'error.code.forbidden' }); });
  await show(settings({ page: 'staff' }));
  await press(() => all('SettingsRow')[0].control.props.onChange(false));
  assert.equal(all('SettingsRow')[0].control.props.checked, true);
  assert.match(text(), /error\.code\.forbidden/);
});

test('a recipient is chosen from the people here, and removed after a question', async () => {
  api(() => ({}));
  await show(settings({ page: 'staff' }));
  const add = all('SettingsCard').find(({ actions }) => actions).actions.props;
  await press(() => add.onClick());
  assert.deepEqual(one('Select').options, [{ value: 'bob', label: 'bob@shop.test' }]);
  await press(() => question().primaryAction.onAction());
  assert.ok(asked.some(({ path, method }) => path === '/storefront/notification-recipients' && method === 'POST'));
  assert.equal(all('Modal', ({ open }) => open).length, 0);

  await press(() => all('SettingsRow').find(({ name }) => name === 'Ann · ann@shop.test').end.props.children[1].props.items[0].onAction());
  assert.equal(asked.some(({ method }) => method === 'DELETE'), false, 'asked first');
  await press(() => question().primaryAction.onAction());
  assert.ok(asked.some(({ path, method }) => path === '/storefront/notification-recipients/ann' && method === 'DELETE'));
});

test('somebody who may only look gets nothing to press', async () => {
  await show(settings({ page: 'staff' }, { canManageSettings: false }));
  assert.equal(all('SettingsRow')[0].control.props.disabled, true);
  assert.ok(all('SettingsCard').every(({ actions }) => !actions));
  assert.equal(all('Menu').length, 0);
});

test('a partner reads names, and chooses nobody', async () => {
  const told = { ...overview, mayChoose: false, candidates: [], recipients: [{ ...ann, email: null }, { ...bob, email: null }],
    mainRecipient: { email: null, from: 'owner', confirmed: true } };
  await show(settings({ page: 'staff', overview: told }));
  assert.deepEqual(all('SettingsRow').filter(({ icon }) => icon).map(({ name }) => name), ['notifications.recipient.unnamed', 'Ann', 'notifications.recipient.unnamed']);
  assert.ok(all('SettingsCard').every(({ actions }) => !actions));
  assert.equal(all('Menu').length, 0);
  assert.ok(all('SettingsRow').filter(({ control }) => control).every(({ control }) => control.props.disabled));
  assert.match(text(), /partner\.error\.storeEmail/);
  assert.ok(rows().length > 0, 'the words of an email stay theirs to change');
});

const template = {
  name: 'contact_message', subject: 'Hello', body: '<p>{{ message.body }}</p>', changed: true, version: 3, unconfirmed: [],
  values: ['shop.name', 'message.body'], subjectValues: ['shop.name'], preview: { subject: 'Hello', html: '<p>x</p>', removed: [] },
};
const field = (label) => one('TextField', (props) => props.label === label);

test('an email is previewed and saved over the version it was read at', async () => {
  api(({ path }) => (path.endsWith('/preview')
    ? { subject: 'New', html: '<p>new</p>', removed: ['script'] }
    : { ...template, subject: 'New', version: 4 }));
  await show(element(EmailTemplateEditor, { handle: 'shop', template, canManage: true }));
  await press(() => field('emailTemplate.subject').onChange('New'));
  assert.match(text(), /emailTemplate\.preview\.stale/);
  await press(() => all('SettingsCard').find(({ title }) => title === 'emailTemplate.preview').actions.props.onClick());
  assert.match(text(), /emailTemplate\.removed/);
  await press(() => one('ContextualSaveBar').saveAction.onAction());
  const put = asked.find(({ method }) => method === 'PUT');
  assert.equal(put.path, '/storefront/notifications/contact_message/template');
  assert.equal(all('ContextualSaveBar').length, 0, 'nothing is left to save');
});

test('refused, everything typed is still there and the field says why', async () => {
  api(() => { throw refuse(422, { reason: 'notifications.error.value', pointer: 'body', params: { value: 'x' } }); });
  await show(element(EmailTemplateEditor, { handle: 'shop', template, canManage: true }));
  await press(() => field('emailTemplate.body').onChange('{{ x }}'));
  await press(() => one('ContextualSaveBar').saveAction.onAction());
  assert.equal(field('emailTemplate.body').value, '{{ x }}');
  assert.match(field('emailTemplate.body').error, /notifications\.error\.value/);
});

test('going back to the default is asked first, and not offered where it is the default', async () => {
  api(() => ({ ...template, changed: false, version: 4 }));
  await show(element(EmailTemplateEditor, { handle: 'shop', template, canManage: true }));
  await press(() => one('Page').secondaryActions[0].onAction());
  assert.equal(asked.length, 0);
  await press(() => question().primaryAction.onAction());
  assert.equal(asked[0].path, '/storefront/notifications/contact_message/template/revert');
  assert.deepEqual(one('Page').secondaryActions, []);
  await leave();
  await show(element(EmailTemplateEditor, { handle: 'shop', template, canManage: false }));
  assert.deepEqual(one('Page').secondaryActions, []);
  assert.equal(field('emailTemplate.body').disabled, true);
});

test('what is drawn runs nothing: the frame allows it nothing', async () => {
  await show(element(EmailTemplateEditor, { handle: 'shop', template, canManage: true }));
  assert.equal(given(({ srcDoc }) => srcDoc !== undefined).sandbox, '');
  assert.match(given(({ srcDoc }) => srcDoc !== undefined).srcDoc, /default-src 'none'/, 'and loads nothing');
});

test('an address nobody confirmed is said to be so, on its page and where the words are written', async () => {
  const profile = { name: 'Shop', contactEmail: 'hello@shop.test', timeZone: 'UTC', baseCurrency: 'USD', address: {}, choices: {} };
  const main = { ...overview.mainRecipient, confirmed: false };
  api(() => ({ email: 'hello@shop.test' }));
  await show(settings({ overview: { ...overview, mainRecipient: main } }, { profile }));
  await press(() => one('Button', ({ children }) => children === 'notifications.email.confirm').onClick());
  assert.deepEqual([asked[0].path, asked[0].method], ['/storefront/store-email/confirmation', 'POST']);
  assert.match(text(), /notifications\.email\.sent/);
  await press(() => one('TextField').onChange('new@shop.test'));
  assert.doesNotMatch(text(), /notifications\.unconfirmed/, 'nothing is said of an address not saved yet');
  await leave();
  await show(settings({}, { profile }));
  assert.match(text(), /notifications\.email\.confirmed/);
  assert.equal(all('Button', ({ children }) => children === 'notifications.email.confirm').length, 0);
  await leave();
  await show(element(EmailTemplateEditor, { handle: 'shop', template: { ...template, unconfirmed: ['hello@shop.test'] }, canManage: true }));
  assert.match(text(), /emailTemplate\.unconfirmed\.body \{"emails":"hello@shop\.test"\}/);
});

test('the link confirms when the button is pressed, and says why when it does not', async () => {
  const { ConfirmStoreEmail } = source('components/auth/ConfirmStoreEmail.tsx');
  const link = { store: 's1', token: 't' };
  const found = { ok: true, storeName: 'Shop', email: 'hello@shop.test' };
  api(() => ({ storeName: 'Shop', email: 'hello@shop.test' }));
  await show(element(ConfirmStoreEmail, { brandName: 'B', link, found }));
  assert.equal(asked.length, 0);
  await press(() => one('Button').onClick());
  assert.equal(asked[0].path, '/auth/store-email/confirm');
  assert.equal(all('Button').length, 0);
  await leave();
  await show(element(ConfirmStoreEmail, { brandName: 'B', link, found: { ok: false, error: 'auth.link.used' } }));
  assert.equal(one('AuthShell').subtitle, 'auth.link.used');
  assert.equal(all('Button').length, 0);
});

test('every email, value and refusal the API can name has words in both languages', async () => {
  const { NOTIFICATIONS } = await import('../../api/dist/storefront/domain/notifications.js');
  const keys = Object.entries(NOTIFICATIONS).flatMap(([name, { values }]) =>
    [`notifications.name.${name}`, `notifications.when.${name}`, ...values.map((value) => `emailTemplate.value.${value}`)]);
  const { readFileSync } = await import('node:fs');
  for (const file of ['domain/notifications.ts', 'application/notification-mail.ts', 'application/notification-service.ts', 'application/store-email-service.ts']) {
    const code = readFileSync(new URL(`../../api/src/storefront/${file}`, import.meta.url), 'utf8');
    keys.push(...[...code.matchAll(/'(notifications\.error\.[\w.]+)'/g)].map(([, key]) => key));
  }
  assert.ok(keys.length > 25);
  assert.deepEqual(keys.filter((key) => !en[key] || !fr[key]), []);
});
