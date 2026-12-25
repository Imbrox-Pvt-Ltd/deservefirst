/**
 * Web · tests/messages.test.mjs
 * A contact message on its own screen: opening it reads it, once; an answer
 * goes to the visitor and nobody else; and it is deleted only when confirmed.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, navigations, one, refuse, source, text, toasts } from './mount.mjs';

const { MessageDetail } = source('components/MessageDetail.tsx');
const { messageStart, messageTime } = source('lib/messages.ts');
const { mailto } = source('lib/mailto.ts');

const message = {
  id: 'm1', email: 'ada@visitor.test', name: 'Ada', body: 'Hello\n<b>there</b>', status: 'new',
  sourcePath: '/pages/contact', createdAt: '2026-12-23T16:30:00.000Z',
};
const screen = (over = {}, canManage = true) =>
  element(MessageDetail, { handle: 'journal', message: { ...message, ...over }, receivedAt: 'today', canManage });
// What can be done with a message stands at the head of its page.
const actions = () => all('Page').flatMap(({ primaryAction, secondaryActions = [], moreActions = [] }) =>
  [primaryAction, ...secondaryActions, ...moreActions].filter(Boolean));
const labels = () => actions().map(({ content }) => content);
const press = (label) => actions().find(({ content }) => content === label).onAction();
const writes = () => asked.filter(({ method }) => method !== 'GET').map(({ method, body }) => [method, body?.status]);

let leave = async () => {};
afterEach(() => leave());

test('opening an unread message reads it once, and marking it unread is not undone', async () => {
  api(() => ({}));
  leave = await mount(screen());
  await act(() => {});
  assert.deepEqual(writes(), [['PATCH', 'read']]);
  await act(() => press('messages.action.unread'));
  assert.deepEqual(writes(), [['PATCH', 'read'], ['PATCH', 'new']]);
  assert.equal(navigations.at(-1), 'push /store/journal/messages');
});

test('a message read before is not written to', async () => {
  api(() => ({}));
  leave = await mount(screen({ status: 'replied' }));
  assert.deepEqual(writes(), []);
  assert.ok(text().includes('<b>there</b>'), 'typed markup is text');
});

test('deleting asks first, and a refusal keeps the message on screen', async () => {
  api(() => { throw refuse(500, { detail: 'English' }); });
  leave = await mount(screen({ status: 'read' }));
  await act(() => press('messages.action.delete'));
  assert.deepEqual(writes(), []);
  await act(() => one('Modal', (props) => props.open).primaryAction.onAction());
  assert.deepEqual(writes(), [['DELETE', undefined]]);
  assert.equal(all('Banner').length, 1);
  assert.deepEqual(navigations, []);

  api(() => ({}));
  await act(() => press('messages.action.delete'));
  await act(() => one('Modal', (props) => props.open).primaryAction.onAction());
  assert.equal(navigations.at(-1), 'push /store/journal/messages');
});

test('a subscriber is an address to remove, with nothing to read or answer', async () => {
  api(() => ({}));
  leave = await mount(screen({ status: 'subscribed', name: null }));
  assert.deepEqual(writes(), []);
  assert.deepEqual(labels(), ['subscribers.action.delete']);
  await act(() => press('subscribers.action.delete'));
  await act(() => one('Modal', (props) => props.open).primaryAction.onAction());
  assert.equal(navigations.at(-1), 'push /store/journal/messages?savedViewId=subscribers');
  assert.equal(toasts.at(-1), 'subscribers.deleted');
});

test('somebody who may only read is offered no way to delete', async () => {
  api(() => ({}));
  leave = await mount(screen({ status: 'read' }, false));
  assert.deepEqual(labels(), ['messages.action.reply', 'messages.action.unread']);
  await leave();
  leave = await mount(screen({ status: 'subscribed' }, false));
  assert.deepEqual(labels(), []);

  const page = readFileSync(new URL('../app/store/[handle]/messages/page.tsx', import.meta.url), 'utf8');
  assert.match(page, /includes\(MANAGE_MESSAGES\)\s*\? \[\{ label: 'subscribers.export'/);
});

test('an answer goes to the visitor, whatever their address holds', () => {
  assert.equal(mailto('ada@visitor.test', 'Re: hi & you'), 'mailto:ada@visitor.test?subject=Re%3A%20hi%20%26%20you');
  const sly = new URL(mailto('a@b.test?bcc=victim@x.test&body=x', 's'));
  assert.deepEqual([...sly.searchParams.keys()], ['subject']);
  assert.equal(mailto('a%40b.test'), 'mailto:a%2540b.test');
  assert.equal(mailto('a@b.test?bcc=v@x.test'), 'mailto:a%40b.test%3Fbcc%3Dv@x.test');
});

test('times are the store’s and long messages are cut in the list only', () => {
  assert.equal(messageTime(message.createdAt, { locale: 'en-GB', timeZone: 'Asia/Tokyo' }), '24 Dec 2026, 1:30');
  assert.equal(messageStart(`a\n\n ${'😀'.repeat(300)}`).endsWith('😀…'), true);
  assert.equal(messageStart('short\ntext'), 'short text');
});

test('a row in the list opens its message', () => {
  const page = readFileSync(new URL('../app/store/[handle]/messages/page.tsx', import.meta.url), 'utf8');
  assert.ok(!page.includes('rowsOpen={false}'), 'the detail screen exists, so rows lead to it');
});

test('the export asks as this store, and only when this admin and this store ask', async () => {
  const { GET } = source('app/store/[handle]/messages/export/route.ts');
  const session = { storeId: 's', locale: 'fr-CA', stores: [{ id: 's', handle: 'shop' }, { id: 'o', handle: 'other' }] };
  api(() => session);
  const answer = globalThis.fetch;
  const files = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('subscribers.csv')) return answer(url, init);
    files.push([new URL(url).search, new Headers(init.headers).get('x-store-handle')]);
    return new Response('a,b');
  };
  const ask = (handle, site) =>
    GET(new Request('http://localhost/x', { headers: site ? { 'sec-fetch-site': site } : {} }), { params: Promise.resolve({ handle }) });

  assert.equal((await ask('shop', 'cross-site')).status, 403);
  assert.equal((await ask('other', 'same-origin')).headers.get('location'), '/store/other/messages?savedViewId=subscribers&export=failed');
  assert.deepEqual(files, []);
  const file = await ask('shop', 'same-origin');
  assert.equal(await file.text(), 'a,b');
  assert.equal(file.headers.get('cache-control'), 'no-store');
  assert.deepEqual(files, [['?language=fr', 'shop']]);
});
