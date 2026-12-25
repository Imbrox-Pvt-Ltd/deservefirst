/**
 * Web · tests/quiet-settings.test.mjs
 * Settings that say what is true here: who is emailed, what an event is called,
 * and that a domain cannot be connected where nobody set that up.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, element, mount, one, source, text } from './mount.mjs';
import { EN as en } from '../../../packages/ui/src/i18n/en.ts';
import { FR as fr } from '../../../packages/ui/src/i18n/fr.ts';

const { NotificationSettings } = source('components/NotificationSettings.tsx');
const { DomainSettings } = source('components/DomainSettings.tsx');

let leave = async () => {};
afterEach(() => leave());

const webhooks = {
  handle: 'shop', canManage: true, subscriptions: [], deliveries: [],
  eventTypes: [
    { type: 'content.page.published', label: 'Page published', description: null, moduleId: 'content' },
    { type: 'new.thing', label: 'A new thing', description: null, moduleId: 'new' },
  ],
};

test('notifications open on who is emailed; webhooks come after, for developers', async () => {
  for (const [contactEmail, said] of [
    ['hello@shop.test', /notifications\.messages\.to \{"email":"hello@shop\.test"\}/],
    [null, /notifications\.messages\.owner/],
    [undefined, /notifications\.messages\.unread/],
  ]) {
    leave = await mount(element(NotificationSettings, { ...webhooks, contactEmail }));
    assert.match(text(), said);
    assert.ok(text().indexOf('notifications.messages') < text().indexOf('notifications.developers'));
    assert.equal(one('Link').url, '/store/shop/settings/general');
    // A module nobody translated keeps its own words, never a code.
    assert.deepEqual(one('Select').options.map(({ value }) => value), ['content.page.published', 'new.thing']);
    assert.equal(one('Select').options[1].label, 'A new thing');
    await leave();
  }
  leave = async () => {};
});

test('every event has a name in both languages', () => {
  const named = Object.keys(en).filter((key) => key.startsWith('webhooks.event.'));
  assert.ok(named.length > 30);
  for (const key of named) assert.ok(fr[key] && fr[key] !== en[key], key);
});

const RECORD = { type: 'TXT', name: '_x.shop.co', value: 'v' };
const domain = {
  id: 'd', host: 'shop.co', role: 'alias', status: 'pending', verifiedAt: null,
  records: { ownership: RECORD, connectivity: null },
};

test('a domain is not asked for, and no address is made up, where that is not set up', async () => {
  leave = await mount(element(DomainSettings, { handle: 'shop', domains: [domain], platformHost: 'shop.test', setUp: false }));
  assert.equal(all('SettingsCard')[0].description, 'domains.error.notSetUp');
  assert.equal(all('TextField').length, 0);
  assert.equal(all('SettingsCard')[0].actions, undefined);
  await leave();
  leave = await mount(element(DomainSettings, { handle: 'shop', domains: [domain], open: domain, platformHost: 'shop.test', setUp: false }));
  assert.match(text(), /domains\.error\.notSetUp/);
  assert.doesNotMatch(text(), /203\.0\.113/);
});
