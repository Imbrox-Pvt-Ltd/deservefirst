/**
 * Web · tests/domain-disconnect.test.mjs
 * Disconnecting a domain is asked first, and says what visitors lose.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, asked, element, mount, one, all, refuse, source, text } from './mount.mjs';

const { DomainSettings } = source('components/DomainSettings.tsx');
const record = { type: 'TXT', name: 'n', value: 'v' };
const domain = (over) => ({
  id: 'd1', host: 'a.example.com', role: 'alias', status: 'verified', verifiedAt: null,
  records: { ownership: record, connectivity: record }, ...over,
});
const open = async (over) => {
  const shown = domain(over);
  const leave = await mount(
    element(DomainSettings, { handle: 'shop', domains: [shown], open: shown, platformHost: 'shop.stores.test' }),
  );
  await act(() => one('Button', (props) => props.children === 'domains.disconnect').onClick());
  return leave;
};
const dialog = () => one('Modal', (props) => props.open);

test('nothing is disconnected until the question is answered', async () => {
  api(() => ({}));
  const leave = await open();
  assert.equal(asked.length, 0);
  assert.match(dialog().title, /a\.example\.com/);
  await act(() => dialog().secondaryAction.onAction());
  assert.equal(all('Modal', (props) => props.open).length, 0);
  assert.equal(asked.length, 0);
  await leave();
});

test('yes disconnects it, and a refusal closes the question and is said', async () => {
  api(() => { throw refuse(404, { code: 'not_found', reason: 'domains.error.gone', params: { x: 1 } }); });
  const leave = await open();
  await act(() => dialog().primaryAction.onAction());
  assert.deepEqual(asked.map(({ method, path }) => `${method} ${path}`), ['DELETE /storefront/domains/d1']);
  assert.equal(all('Modal', (props) => props.open).length, 0);
  assert.match(text(), /domains\.error\.gone/);
  await leave();
});

test('the effect depends on what the domain does today', async () => {
  for (const [over, key] of [
    [{ status: 'pending' }, 'pending'],
    [{}, 'verified'],
    [{ role: 'primary' }, 'primary'],
  ]) {
    api(() => ({}));
    const leave = await open(over);
    assert.match(text(), new RegExp(`domains\\.disconnect\\.${key} `));
    await leave();
  }
});
