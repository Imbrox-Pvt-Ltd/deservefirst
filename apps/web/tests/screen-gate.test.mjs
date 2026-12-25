/**
 * Web · tests/screen-gate.test.mjs
 * Every admin page goes through one door, and the door knows its right.
 *
 * Walks the pages, so a new one cannot be added without the wrapper, and
 * compares each right with the one its module declares. Then it is tried: a
 * page somebody may not open must not run, and so asks for no data.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { api, refuse, source } from './mount.mjs';

const { SCREENS } = source('lib/screen-rights.ts');
const { adminScreen } = source('lib/admin-screen.tsx');
const APP = new URL('../app', import.meta.url).pathname;
const API = new URL('../../api/src', import.meta.url).pathname;
const PROTECTED = /^(store|platform|account|store-create|partners|dashboard|organization)\//;

const addressOf = (file) => `/${file.split('/').slice(0, -1).join('/')}`
  .replace(/\[\[?\.\.\.(\w+)\]\]?/g, '*$1').replace(/\[(\w+)\]/g, ':$1');
const pages = readdirSync(APP, { recursive: true }).filter((file) => /(^|\/)page\.tsx$/.test(file) && PROTECTED.test(file));

test('every admin page is behind the door, under its own address', () => {
  assert.ok(pages.length > 100, `the walk still finds the pages (${pages.length})`);
  const wrong = pages.filter((file) =>
    !readFileSync(join(APP, file), 'utf8').includes(`export default adminScreen('${addressOf(file)}', `));
  assert.deepEqual(wrong, []);
  assert.deepEqual(Object.keys(SCREENS).sort(), pages.map(addressOf).sort());
});

test('a right here is the right the module declares for that screen', () => {
  const declared = new Map();
  for (const file of readdirSync(API, { recursive: true }).filter((one) => one.endsWith('.manifest.ts'))) {
    const routes = /^ {2}routes: \[([\s\S]*?)^ {2}\],/m.exec(readFileSync(join(API, file), 'utf8'))?.[1] ?? '';
    for (const [, path, right] of routes.matchAll(/path: '([^']+)',[^}]*?permission: '([^']+)'/g)) declared.set(path, right);
  }
  assert.ok(declared.size > 40, `the walk still finds the declarations (${declared.size})`);
  const differ = [...declared].filter(([path, right]) => SCREENS[path] && SCREENS[path].right !== right);
  assert.deepEqual(differ, []);
});

const store = { id: 's1', handle: 'shop', name: 'Shop', status: 'active' };
const session = (permissions, more = {}) => ({ userId: 'u1', storeId: 's1', locale: 'en', permissions, stores: [store], ...more });
const props = (handle = 'shop') => ({ params: Promise.resolve({ handle }) });

/** Opens a page as somebody, and says whether it ran and what was asked for. */
async function open(address, who, { access = [], handle } = {}) {
  let ran = false;
  api(({ path }) => {
    if (path === '/auth/session') { if (who instanceof Error) throw who; return who; }
    if (path === '/platform/module-access') { if (access instanceof Error) throw access; return access; }
    throw new Error(`asked for ${path}`);
  });
  const drawn = await adminScreen(address, async () => { ran = true; return 'the page'; })(props(handle))
    .catch((error) => ({ sent: String(error.digest ?? error) }));
  return { ran, drawn };
}

test('without the right the page does not run', async () => {
  const { ran, drawn } = await open('/store/:handle/pages', session(['files.read']));
  assert.equal(ran, false);
  assert.equal(drawn.props.right, 'content.read');
  assert.equal((await open('/store/:handle/pages', session(['content.read']))).drawn, 'the page');
});

test('a store of somebody else, and nobody signed in, are sent away', async () => {
  const other = await open('/store/:handle', session(['content.read']), { handle: 'not-mine' });
  assert.equal(other.ran, false);
  assert.match(other.drawn.sent, /REDIRECT/);
  const nobody = await open('/account', refuse(401));
  assert.equal(nobody.ran, false);
  assert.match(nobody.drawn.sent, /REDIRECT/);
});

test('a feature the store does not have does not run its page', async () => {
  const access = [{ id: 'content', available: false, routes: ['/store/:handle/pages'] }];
  const { ran, drawn } = await open('/store/:handle/pages', session(['content.read']), { access });
  assert.equal(ran, false);
  assert.equal(drawn.props.handle, 'shop');
});

test('the operator’s screens need a right over the platform', async () => {
  const merchant = await open('/platform', session(['content.read']));
  assert.equal(merchant.ran, false);
  assert.match(merchant.drawn.sent, /REDIRECT/);
  const stores = await open('/platform/stores', session(['content.read']));
  assert.equal(stores.ran, false);
  assert.match(stores.drawn.sent, /REDIRECT/, 'and is not told the name of the right');
  assert.equal((await open('/platform/users', session(['platform.stores.read']))).drawn.props.right, 'platform.users.read');
  assert.equal((await open('/platform', session(['platform.stores.read']))).ran, true);
});

test('no answer is not a refusal: the page runs and keeps what is open', async () => {
  const busy = refuse(503, { code: 'internal_error', reason: 'error.busy', params: { seconds: 3 } });
  assert.equal((await open('/store/:handle/pages', session(['content.read']), { access: busy })).ran, true);
  // The rights at hand are those of the other store.
  const elsewhere = session([], { storeId: 's2', stores: [store, { ...store, id: 's2', handle: 'two' }] });
  assert.equal((await open('/store/:handle/pages', elsewhere)).ran, true);
});

test('an address with escaped letters is sent to the screen, not told that it is missing', async () => {
  const { default: Section } = source('app/store/[handle]/[...section]/page.tsx');
  const visit = async (...section) => {
    api(({ path }) => (path === '/auth/session' ? session(['content.read']) : []));
    return Section({ params: Promise.resolve({ handle: 'shop', section }) }).catch((error) => error.redirectTo ?? error.message);
  };
  assert.equal(await visit('content', 'articles'), '/store/shop/content/articles');
  assert.equal(await visit('content', 'nothing-here'), 'notFound');
});
