/**
 * Web · tests/store-dates.test.mjs
 * Dates are written on the store's clock, and days without a time stay put.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

import { element, mount, source, text } from './mount.mjs';

const { formatMerchantDate, withMerchantDates } = source('app/format-merchant-date.ts');
const { StoreTime, useStoreTime, useCalendarDate } = source('components/StoreTime.tsx');

// Late evening in UTC is already tomorrow in Kolkata.
const moment = '2026-12-23T20:15:00.000Z';
const kolkata = { timeZone: 'Asia/Kolkata' };
const plain = (value) => value.replace(/[\u00a0\u202f]/g, ' ');

test('a moment takes the store’s day and hour; a calendar date keeps its own', () => {
  assert.equal(formatMerchantDate(moment, 'en', kolkata), 'Dec 24, 2026');
  assert.equal(plain(formatMerchantDate(moment, 'en', { ...kolkata, withTime: true })), 'Dec 24, 2026, 1:45 AM');
  assert.equal(plain(formatMerchantDate(moment, 'fr', { ...kolkata, withTime: true })), '24 déc. 2026, 1:45');
  assert.equal(formatMerchantDate('2026-12-23T00:00:00.000Z', 'en'), 'Dec 23, 2026');
  assert.equal(formatMerchantDate(null, 'en'), null);
  assert.equal(formatMerchantDate('soon', 'en'), 'soon');
  assert.deepEqual(withMerchantDates([{ id: 1, at: moment }, { id: 2 }], 'at', 'en', kolkata), [
    { id: 1, at: 'Dec 24, 2026' }, { id: 2 },
  ]);
});

test('every screen inside the store gets the store’s clock', async () => {
  const Dates = () => `${useStoreTime()(moment)} / ${useCalendarDate()('2026-12-23T00:00:00.000Z')}`;
  const leave = await mount(
    element(StoreTime, { clock: { ...kolkata, locale: 'en' } }, element(Dates)),
  );
  assert.equal(text(), 'Dec 24, 2026 / Dec 23, 2026');
  await leave();
});

/** Screens with no store open: an operator's, a partner's, an organisation's. */
const NO_STORE = new Set([
  'AppHealth.tsx', 'AppLogs.tsx', 'AppVersions.tsx', 'AppWebhookMonitoring.tsx', 'DevMailbox.tsx',
  'OrganizationDetails.tsx', 'PartnerAdDetail.tsx', 'PartnerAds.tsx', 'platform/ModuleHistory.tsx',
]);

test('no store screen writes a date by itself', () => {
  const root = new URL('../components/', import.meta.url);
  const own = readdirSync(root, { recursive: true })
    .filter((file) => file.endsWith('.tsx') && !NO_STORE.has(file))
    .filter((file) => /toLocale(Date|Time)String|DateTimeFormat|new Date\([^)]*\)\.toLocaleString/.test(readFileSync(new URL(file, root), 'utf8')));
  assert.deepEqual(own, []);
});
