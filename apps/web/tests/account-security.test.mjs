/**
 * Web · tests/account-security.test.mjs
 * Changing one's password, and signing out of other devices.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, source } from './mount.mjs';

const { PasswordSettings } = source('components/account/PasswordSettings.tsx');
const { DeviceSettings } = source('components/account/DeviceSettings.tsx');
const { adoptRenewedSession } = source('lib/session-cookie.ts');

let leave = async () => {};
afterEach(async () => { await leave(); leave = async () => {}; });
const field = (label) => one('TextField', (props) => props.label === label);
const press = (words) => act(() => one('Button', ({ children }) => children === words).onClick());

async function typePassword(onChanged = () => {}) {
  asked.length = 0;
  leave = await mount(element(PasswordSettings, { onChanged }));
  // Closed, the row's button stands inside the row and is not drawn by the stand-in.
  await act(() => one('SettingsRow').end.props.onClick());
  await act(() => field('security.password.current').onChange('old one'));
  await act(() => field('security.password.new').onChange('a new one here'));
  await press('security.password.change');
}

test('a wrong password is said at its own field, and both stay typed', async () => {
  api(() => { throw { status: 422, refused: { code: 'invalid', detail: 'x', reason: 'security.error.password' } }; });
  await typePassword();
  assert.equal(field('security.password.current').error, 'security.error.password');
  assert.equal(field('security.password.new').error, undefined);
  assert.equal(field('security.password.new').value, 'a new one here');
});

test('a changed password closes the form and reads the devices again', async () => {
  let read = 0;
  api(() => ({ revoked: 2 }));
  await typePassword(() => { read += 1; });
  assert.deepEqual(asked.at(-1).body, { currentPassword: 'old one', newPassword: 'a new one here' });
  assert.equal(all('TextField').length, 0);
  assert.equal(read, 1);
});

test('the renewed session reaches the browser; no cookie in the answer changes nothing', async () => {
  const headers = (await import('node:module')).createRequire(import.meta.url)('next/headers');
  const set = [];
  headers.cookies = async () => ({ get: () => undefined, set: (...entry) => set.push(entry) });
  await adoptRenewedSession(null);
  assert.equal(set.length, 0);
  await adoptRenewedSession('df_session=abc%3D; Path=/; HttpOnly');
  assert.equal(set[0][1], 'abc=');
  assert.equal(set[0][2].httpOnly, true);
});

const device = (id, more = {}) => ({
  id, browser: 'Chrome', system: 'macOS', createdAt: '2026-12-01T00:00:00Z', lastSeenAt: '2026-12-02T00:00:00Z', current: false, ...more,
});

test('this device has no button, another one is ended by its id and the list read again', async () => {
  asked.length = 0;
  let read = 0;
  leave = await mount(element(DeviceSettings, {
    devices: { ok: true, data: [device('here', { current: true }), device('there', { browser: null })] }, onRead: () => { read += 1; },
  }));
  const [here, there] = all('SettingsRow');
  assert.equal(here.end.props.children, 'security.device.this');
  assert.equal(there.name, 'macOS');
  api(() => ({ revoked: true }));
  await act(() => there.end.props.onClick());
  assert.equal(asked.at(-1).path, '/auth/sessions/there/revoke');
  assert.equal(read, 1);
});

test('a list that could not be read says so, and is not an empty one', async () => {
  leave = await mount(element(DeviceSettings, { devices: { ok: false, error: 'error.unreachable' }, onRead() {} }));
  assert.equal(all('SettingsRow').length, 0);
  assert.equal(one('Banner').children, 'error.unreachable');
});

test('the last use is written on the clock of the reader, not on that of a store or in UTC', async () => {
  const was = process.env.TZ;
  process.env.TZ = 'Asia/Kolkata';
  try {
    leave = await mount(element(DeviceSettings, { devices: { ok: true, data: [device('a', { lastSeenAt: '2026-12-24T19:48:00Z' })] }, onRead() {} }));
    assert.match(one('SettingsRow').line, /25.*1.{1,3}18/);
  } finally {
    if (was === undefined) delete process.env.TZ; else process.env.TZ = was;
  }
});
