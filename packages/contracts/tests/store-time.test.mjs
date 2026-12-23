/**
 * Contracts · tests/store-time.test.mjs
 * The schedule a merchant typed is the schedule that is kept.
 * Layer: contracts/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import {
  formatStoreTime, instantFromStoreTime, nextHalfHour, storeTimeFrom, usableTimeZone,
} from '../dist/index.js';

test('09:00 in the store is 09:00 in the store, whatever zone the browser is in', () => {
  assert.equal(instantFromStoreTime('2027-01-15T09:00', 'Asia/Kolkata'), '2027-01-15T03:30:00.000Z');
  assert.equal(instantFromStoreTime('2027-01-15T09:00', 'America/New_York'), '2027-01-15T14:00:00.000Z');
  assert.equal(storeTimeFrom('2027-01-15T03:30:00.000Z', 'Asia/Kolkata'), '2027-01-15T09:00');
});

test('showing a schedule and saving it again never moves it', () => {
  for (const zone of ['UTC', 'Asia/Kolkata', 'America/New_York', 'Australia/Lord_Howe', 'Pacific/Kiritimati']) {
    let at = '2027-06-30T18:30:00.000Z';
    for (let round = 0; round < 5; round += 1) at = instantFromStoreTime(storeTimeFrom(at, zone), zone);
    assert.equal(at, '2027-06-30T18:30:00.000Z', zone);
  }
});

test('the same wall time either side of a clock change is two different offsets', () => {
  // New York springs forward on 14 March 2027 and falls back on 7 November.
  assert.equal(instantFromStoreTime('2027-03-13T09:00', 'America/New_York'), '2027-03-13T14:00:00.000Z');
  assert.equal(instantFromStoreTime('2027-03-14T09:00', 'America/New_York'), '2027-03-14T13:00:00.000Z');
  assert.equal(instantFromStoreTime('2027-11-07T09:00', 'America/New_York'), '2027-11-07T14:00:00.000Z');
});

test('a skipped hour moves forward, and a repeated hour is the first of the two', () => {
  const skipped = instantFromStoreTime('2027-03-14T02:30', 'America/New_York');
  assert.equal(skipped, '2027-03-14T07:30:00.000Z');
  assert.equal(storeTimeFrom(skipped, 'America/New_York'), '2027-03-14T03:30');
  assert.equal(instantFromStoreTime('2027-11-07T01:30', 'America/New_York'), '2027-11-07T05:30:00.000Z');
  assert.equal(instantFromStoreTime('2027-10-31T02:30', 'Europe/Paris'), '2027-10-31T00:30:00.000Z');
});

test('half a date, or a date nobody has, is not a moment', () => {
  for (const bad of ['', '2027-02-31T09:00', '2027-01-15', '2027-01-15T25:00', 'tomorrow']) {
    assert.equal(instantFromStoreTime(bad, 'UTC'), null, bad);
  }
  assert.equal(storeTimeFrom(null, 'UTC'), '');
  assert.equal(storeTimeFrom('nonsense', 'UTC'), '');
});

test('an unknown zone is UTC and says so', () => {
  assert.equal(usableTimeZone('Mars/Olympus'), 'UTC');
  assert.equal(usableTimeZone(null), 'UTC');
  assert.equal(usableTimeZone('Asia/Kolkata'), 'Asia/Kolkata');
});

test('a new schedule starts at the next half hour on the store clock', () => {
  const now = Date.parse('2027-01-15T03:40:00.000Z');
  assert.equal(nextHalfHour(now, 'UTC'), '2027-01-15T04:00');
  assert.equal(nextHalfHour(now, 'Asia/Kolkata'), '2027-01-15T09:30');
});

test('a listed date is the store day, not the UTC day', () => {
  const late = '2027-01-15T20:00:00.000Z';
  assert.equal(formatStoreTime(late, { timeZone: 'Asia/Kolkata', locale: 'en' }), 'Jan 16, 2027');
  assert.equal(formatStoreTime(late, { timeZone: 'UTC', locale: 'fr' }), '15 janv. 2027');
});

test('a date is written the same by every engine, in each language', () => {
  const at = (locale, withTime = true) =>
    formatStoreTime('2026-09-07T04:05:00.000Z', { timeZone: 'UTC', locale, withTime });
  assert.deepEqual(
    ['en', 'en-US', 'en-GB', 'fr-FR', 'fr-CA', 'de-DE', 'hi-IN', 'xx'].map((locale) => at(locale)),
    [
      'Sep 7, 2026, 4:05 AM', 'Sep 7, 2026, 4:05 AM', '7 Sep 2026, 4:05', '7 sept. 2026, 4:05',
      '7 sept. 2026, 4 h 05', '7. Sept. 2026, 4:05', '7 सित॰ 2026, 4:05 AM', 'Sep 7, 2026, 4:05 AM',
    ],
  );
  assert.equal(
    formatStoreTime('2026-12-07T12:00:00.000Z', { timeZone: 'UTC', locale: 'en', withTime: true }),
    'Dec 7, 2026, 12:00 PM',
  );
  const asked = readFileSync(new URL('../src/written-date.ts', import.meta.url), 'utf8');
  assert.doesNotMatch(asked, /Intl\.|toLocale/);
});
