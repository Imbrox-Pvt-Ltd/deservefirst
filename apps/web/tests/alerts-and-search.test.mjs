/**
 * Web · tests/alerts-and-search.test.mjs
 * What the bell counts as seen, what the search over a screen may ask, and
 * whose number format the cards of Home use.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { all, api, asked, act, element, mount, refuse, source, text } from './mount.mjs';

const { stillSeen, useAlerts } = source('components/use-alerts.ts');
const { lookUpInStore } = source('app/actions/store-lookup.ts');
const { Dashboard } = source('components/Dashboard.tsx');
const { StoreTime } = source('components/StoreTime.tsx');

let leave = async () => {};
afterEach(() => leave());

const kept = new Map();
globalThis.localStorage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => void kept.set(key, value) };

test('an alert that was read is new again when more is waiting, also after some was dealt with', async () => {
  let shown;
  const Bell = ({ waiting }) => {
    shown = useAlerts('shop', waiting);
    return null;
  };
  const unread = () => shown.alerts.filter((alert) => !alert.read).map((alert) => alert.id);
  const visit = async (waiting) => {
    await leave();
    leave = await mount(element(Bell, { waiting }));
  };
  await visit({ messages: 3, comments: 0 });
  assert.deepEqual(unread(), ['messages']);
  await act(() => shown.markRead(['messages']));
  assert.deepEqual(unread(), []);
  await visit({ messages: 1, comments: 0 });
  assert.deepEqual(unread(), [], 'two were dealt with, nothing came');
  await visit({ messages: 2, comments: 0 });
  assert.deepEqual(unread(), ['messages'], 'one more came');
  assert.deepEqual(stillSeen({ messages: 'x' }, { messages: 1, comments: 0 }), { messages: 0, comments: 0 });
});

const SESSION = { userId: 'u1', storeId: 's1', permissions: ['content.read'], stores: [{ id: 's1', handle: 'shop', name: 'Shop' }, { id: 's2', handle: 'other', name: 'Other' }] };
const answers = (list) => ({ path }) =>
  path.startsWith('/auth/session') ? SESSION
    : path.startsWith('/platform/module-access') ? [{ id: 'content', available: true }]
      : list(path);

test('the search over a screen asks only the store the session is on, and one failure hides nothing else', async () => {
  api(answers((path) => {
    if (path.startsWith('/content/pages')) throw refuse(500);
    return [{ id: 'r1', title: 'Letters', name: 'Letters' }];
  }));
  assert.deepEqual(await lookUpInStore('other', 'letters', null), [], 'the page is on another store');
  assert.equal(asked.some(({ path }) => path.startsWith('/content')), false);
  assert.deepEqual(await lookUpInStore('shop', '   ', null), []);

  const groups = await lookUpInStore('shop', 'letters', null);
  assert.equal(groups.find((group) => group.id === 'pages').failed, true);
  assert.ok(groups.some((group) => !group.failed && group.hits[0].title === 'Letters'), JSON.stringify(groups));
  assert.deepEqual((await lookUpInStore('shop', 'letters', 'pages')).map((group) => group.id), ['pages']);
});

test('Home writes numbers as the reader does, and says when it could not be read', async () => {
  const widgets = [
    { id: 'a', label: 'A', kind: 'metric', value: 1234567 },
    { id: 'b', label: 'B', kind: 'metric', value: 2, format: 'duration' },
  ];
  const home = (given) =>
    element(StoreTime, { clock: { timeZone: 'UTC', locale: 'fr-CA' } }, element(Dashboard, { handle: 'shop', widgets: given }));
  leave = await mount(home(widgets));
  assert.ok(text().includes(new Intl.NumberFormat('fr-CA').format(1234567)), text());
  assert.match(text(), /dashboard\.days/);
  await leave();
  leave = await mount(home(null));
  assert.equal(all('Banner').length, 1);
  assert.doesNotMatch(text(), /dashboard\.empty/);
});
