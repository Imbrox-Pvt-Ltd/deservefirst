/**
 * Web · tests/opened-store.test.mjs
 * What a page does goes to the store the page was opened for, or nowhere.
 *
 * Every server action is found on disk and called, so a new one is covered the
 * day it is written.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { createTranslator } from '../../../packages/ui/src/i18n/translate.ts';
import { api, asked, refuse, source } from './mount.mjs';

const ACTIONS = new URL('../app/actions/', import.meta.url);
const PAGE = '/store/shop/products?query=x';
/** These go another way: nobody has a store yet, the store is what they change, or the session is renewed. */
const SIGNING_IN = new Set(['confirm-address.ts', 'auth.ts', 'email-requests.ts', 'account-password.ts', 'confirm-store-email.ts']);
const OTHER = { code: 'precondition_failed', detail: 'English', reason: 'error.otherStore', params: { store: 'shop' } };

const request = (entries) => {
  createRequire(import.meta.url)('next/headers').headers = async () => new Headers(entries);
};
/** The headers each call to the API carried, beside what `api` records. */
const listen = (answer) => {
  api(answer);
  const send = globalThis.fetch;
  const headers = [];
  globalThis.fetch = (url, init) => {
    headers.push(new Headers(init?.headers));
    return send(url, init);
  };
  return headers;
};

const files = readdirSync(ACTIONS).filter((name) => name.endsWith('.ts'));
const forStore = files.flatMap((file) => {
  const text = readFileSync(new URL(file, ACTIONS), 'utf8');
  return [...text.matchAll(/^export async function (\w+)\(\s*(?:handle|storeHandle): string,?([^{]*?)\)?: /gms)]
    .map(([, name]) => ({ file, name }));
});

/** Enough of an answer for the actions that look at the session first. */
const SESSION = { storeId: 's', stores: [{ id: 's', handle: 'shop', name: 'Shop' }], locale: 'fr' };
const answers = ({ path }) => (path === '/auth/session' ? SESSION : { id: 'x', version: 1 });
/** For the few that read their arguments before they ask anything. */
const ARGUMENTS = {
  saveCompanyLocations: ['x', 1, []],
  saveCompanyContacts: ['x', 1, []],
  setFilesStatus: [['x'], 'ready'],
  approveInstall: [{ grant: true, clientId: 'x', redirectUri: 'https://app.test/', scopes: [] }],
};

test('an action given a store sends the store its page was opened for', async () => {
  assert.ok(forStore.length > 100, `${forStore.length} actions found`);
  request({ 'x-df-path': PAGE });
  for (const { file, name } of forStore) {
    const headers = listen(answers);
    // Most of these arguments are nonsense. What matters is what was sent.
    await source(`app/actions/${file}`)[name]('shop', ...(ARGUMENTS[name] ?? ['x', 'x', 'x', 'x', 'x'])).catch(() => {});
    const sent = headers.filter((_, index) => asked[index].path !== '/auth/session');
    assert.ok(sent.length > 0, `${file} ${name} asked the API nothing, so this shows nothing`);
    for (const header of sent) assert.equal(header.get('x-store-handle'), 'shop', `${file} ${name}`);
  }
});

test('staff and account actions send the store of a store’s page, and none from elsewhere', async () => {
  const staff = source('app/actions/staff.ts');
  const account = source('app/actions/account.ts');
  const calls = [...Object.values(staff), ...Object.values(account)].filter((value) => typeof value === 'function');
  assert.ok(calls.length >= 6, `${calls.length} actions found`);
  for (const [page, store] of [[PAGE, 'shop'], ['/account', null], ['/organization/o/settings/organization-details', null]]) {
    request({ 'x-df-path': page });
    for (const call of calls) {
      const headers = listen(answers);
      await call('x', 'x').catch(() => {});
      assert.ok(headers.length > 0, `${call.name} asked the API nothing`);
      // One's own name and language belong to no store, wherever they are changed.
      const expected = ['saveAccount', 'keepSignupLanguage'].includes(call.name) ? null : store;
      for (const header of headers) assert.equal(header.get('x-store-handle'), expected, `${call.name} from ${page}`);
    }
  }
});

test('no action reaches the API by a way that leaves the store out', () => {
  for (const file of files.filter((name) => !SIGNING_IN.has(name))) {
    const text = readFileSync(new URL(file, ACTIONS), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    assert.doesNotMatch(text, /\bfetch\(|API_URL|lib\/auth-call'/, `${file} goes round lib/api.ts`);
  }
});

test('the store is the page’s, and only on a store’s page', async () => {
  const { openedStoreHeaders } = source('lib/request-facts.ts');
  for (const [page, store] of [
    ['/store/shop', 'shop'], ['/store/shop?x=/store/other', 'shop'], ['/store/caf%C3%A9/x', 'café'],
    ['/partners/p/stores', undefined], ['/', undefined], [undefined, undefined],
  ]) {
    request(page ? { 'x-df-path': page } : {});
    assert.equal((await openedStoreHeaders('/auth/store-profile'))['x-store-handle'], store, page);
  }
  // The store's own frame asks these to learn that it must send somebody through the door.
  request({ 'x-df-path': PAGE });
  assert.deepEqual(await openedStoreHeaders('/auth/session'), {});
});

test('the refusal is in the reader’s language, on screens that show only a sentence', async (t) => {
  t.mock.method(console, 'error', () => {});
  request({ 'x-df-path': PAGE });
  listen((call) => {
    if (call.path === '/auth/session') return SESSION;
    throw refuse(412, OTHER);
  });
  // `mount.mjs` stands in for the whole UI kit; these are its real words.
  source('lib/server-translate.ts').translatorFor = (locale) => createTranslator({ en: EN, fr: FR }, locale);
  const { saveStoreProfile } = source('app/actions/store-profile.ts');
  const answer = await saveStoreProfile('shop', { name: 'New' });
  assert.equal(answer.ok, false);
  assert.match(answer.error, /ouverte sur shop.*Rien n’a été fait/);
  // Moderation answers with keys of its own for everything else.
  const comments = source('app/actions/comments.ts');
  for (const refused of [await comments.moderateComment('shop', 'c', 'approve', 1), await comments.moderateComments('shop', ['c'], 'spam')]) {
    assert.match(refused.error, /ouverte sur shop.*Rien n’a été fait/);
  }
});

test('a link to a store that is only on the screen does not open it', async () => {
  const headers = listen(answers);
  const { GET } = source('app/enter/[handle]/route.ts');
  const ask = (entries) => GET(
    new Request('http://localhost/enter/shop', { headers: entries }), { params: Promise.resolve({ handle: 'shop' }) },
  );
  assert.equal((await ask({ 'next-router-prefetch': '1' })).status, 204);
  assert.equal(headers.length, 0, 'nothing was asked, so nothing moved');
  await ask({}).catch(() => {}); // Ends in a redirect, which `mount.mjs` has no stand-in for.
  assert.ok(asked.some((call) => call.path === '/auth/switch-store'), 'a click still enters');
});
