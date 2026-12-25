/**
 * Web · tests/routes.test.mjs
 * Walks docs/parity/fleet/cms-release/ROUTES.md, so that the table stays true:
 * our addresses open, former ones redirect once and keep their query, no link of
 * ours leads to a redirect or to nothing, and nobody goes in a circle.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';

import * as contracts from '../../../packages/contracts/dist/index.js';
import { api, refuse, source } from './mount.mjs';

const { NextRequest } = createRequire(import.meta.url)('next/server');
const { MOVED_PATHS, movedAddress } = contracts;
const { middleware } = source('middleware.ts');
const { SESSION_COOKIE } = source('lib/auth-entry.ts');
const WEB = fileURLToPath(new URL('..', import.meta.url));
const ORIGIN = 'http://admin.test';

// --- the table -------------------------------------------------------------------

const doc = readFileSync(new URL('../../../docs/parity/fleet/cms-release/ROUTES.md', import.meta.url), 'utf8');
const sections = Object.fromEntries(
  doc.split('\n## ').slice(1).map((part) => [
    part.split('\n')[0],
    part.split('\n').filter((line) => line.startsWith('| `')).map((line) => line.slice(2, -2).split(' | ')),
  ]),
);
const former = sections['Addresses that moved'];
const onlyOurs = sections['Addresses only we have, or whose reference address was not captured'];
const rows = Object.values(sections).flat().filter((cells) => cells.length === 6)
  .map(([reference, ours, , , , result]) => ({ reference, ours, result }));
const codeIn = (cell) => /`([^`]+)`/.exec(cell)?.[1] ?? null;
/** An address to visit, from a pattern of the table. */
const sample = (pattern) => pattern.split('?')[0].replace(/\/…/, '/x').replace(/\{[\w-]+\}/g, 'a');

// --- what is served --------------------------------------------------------------

const files = readdirSync(join(WEB, 'app'), { recursive: true });
const served = files.filter((file) => /(^|\/)(page\.tsx|route\.ts)$/.test(file)).map((file) => {
  const parts = file.split('/').slice(0, -1);
  const pattern = parts.map((part) =>
    part.startsWith('[[...') ? '(?:/.+)?' : part.startsWith('[...') ? '/.+' : part.startsWith('[') ? '/[^/]+' : `/${part}`);
  // The closest match serves, as in the router: a fixed part before a named one, and any rest last.
  const rank = parts.map((part) => (part.startsWith('[[') ? '3' : part.startsWith('[...') ? '2' : part.startsWith('[') ? '1' : '0')).join('');
  return { file, rank, is: new RegExp(`^${pattern.join('') || '/'}$`) };
}).sort((a, b) => a.rank.localeCompare(b.rank));

const CATCH_ALL = 'store/[handle]/[...section]/page.tsx';
const FORMER_TYPES = 'store/[handle]/content/metaobjects/[id]/[[...rest]]/route.ts';
const SETTINGS = 'store/[handle]/settings/[[...section]]/page.tsx';
const servedBy = (path) => served.find((one) => one.is.test(path))?.file ?? null;

const SESSION = { userId: 'u', storeId: 'id-a', locale: 'en', permissions: ['store.read', 'store.settings.read', 'organization.users.read'], stores: [{ id: 'id-a', handle: 'a', name: 'A', status: 'active' }] };
const ROLES = { roles: [{ id: 'a', name: 'Editor', permissions: [] }], permissions: [] };
const missing = (error) => error.message === 'notFound';

/** Whether an address has a screen or a door, asking the pages that answer for many. */
async function opens(path) {
  const file = servedBy(path);
  if (!file || file === FORMER_TYPES) return false;
  if (file !== CATCH_ALL && file !== SETTINGS) return true;
  api(({ path: asked }) => {
    if (asked === '/auth/store-profile') throw refuse(403);
    if (asked === '/auth/organization/roles') return ROLES;
    // One of each record that has a page inside Settings.
    if (asked === '/auth/organization/users') return { people: [{ userId: 'a', stores: [] }], invitations: [], roles: [], stores: [] };
    if (asked === '/storefront/domains') return { domains: [{ id: 'a', host: 'a.test' }], setUp: true };
    if (asked === '/content/policies') return [{ policyType: 'a', handle: 'a-policy' }];
    return asked === '/auth/session' ? SESSION : asked === '/auth/organization' ? { id: 'a' } : [];
  });
  const section = path.split('/').slice(file === SETTINGS ? 4 : 3);
  try {
    await source(`app/${file}`).default({ params: Promise.resolve({ handle: 'a', section }) });
  } catch (error) {
    if (missing(error)) return false;
    // A section that is off, or not for this person, is one we have.
    if (!error.redirectTo) throw error;
  }
  return true;
}

test('the table is read, and has every kind of result', () => {
  assert.ok(rows.length > 140, String(rows.length));
  for (const kind of ['same', 'different', 'missing', 'module off']) assert.ok(rows.some(({ result }) => result.startsWith(kind)), kind);
  assert.ok(former.length > 10 && onlyOurs.length > 10);
});

test('every address of ours in the table opens, and is where it stays', async () => {
  for (const cell of [...rows.map(({ ours }) => ours), ...onlyOurs.map(([ours]) => ours), ...former.map(([, now]) => now)]) {
    const pattern = codeIn(cell);
    if (!pattern) continue;
    assert.ok(await opens(sample(pattern)), pattern);
    assert.equal(movedAddress(sample(pattern)), null, pattern);
  }
});

test('"same" and "module off" are the very address of the reference', () => {
  for (const { reference, ours, result } of rows) {
    if (/^(same|module off)/.test(result)) assert.equal(codeIn(ours), codeIn(reference));
    if (result.startsWith('missing')) assert.equal(ours, '–');
  }
});

test('an address we do not have is not found, instead of being explained away', async () => {
  const wrong = [];
  for (const { reference } of rows.filter((row) => row.result.startsWith('missing'))) {
    // Served by the screen of something else, as `/roles` would be by a person's page, is wrong too.
    if (await opens(sample(codeIn(reference)))) wrong.push(reference);
  }
  assert.deepEqual(wrong, []);
});

// --- the redirects ----------------------------------------------------------------

const visit = (address, signedIn) => {
  const answer = middleware(new NextRequest(`${ORIGIN}${address}`, {
    headers: { host: 'admin.test', 'sec-fetch-site': 'none', 'sec-fetch-dest': 'document', ...(signedIn ? { cookie: `${SESSION_COOKIE}=x` } : {}) },
  }));
  const to = answer.headers.get('location');
  if (to) assert.equal(new URL(to).origin, ORIGIN, `${address} stays here`);
  return { status: answer.status, to: to && to.slice(ORIGIN.length) };
};
const BY_THE_API = '{type-id}';

test('a former address redirects for good, once, with its query, signed in or not', () => {
  for (const [old, now] of former) {
    if (old.includes(BY_THE_API)) continue;
    const from = codeIn(old).replace('/…', '/x').replace(/\{[\w-]+\}/g, 'a');
    const to = sample(codeIn(now));
    for (const signedIn of [true, false]) {
      const asked = `${from}${from.includes('?') ? '&' : '?'}q=1%262&returnPath=%2F%2Felsewhere.test`;
      assert.deepEqual(visit(asked, signedIn), { status: 308, to: `${to}?q=1%262&returnPath=%2F%2Felsewhere.test` });
    }
    assert.equal(visit(`${to}?q=1`, true).to, null, `${to} is the end`);
    assert.deepEqual(visit(`${to}?q=1`, false), { status: 307, to: `/lookup?returnPath=${encodeURIComponent(`${to}?q=1`).replace(/%20/g, '+')}` });
  }
});

test('the table names every move there is', () => {
  const written = former.map(([old, now]) => [codeIn(old), codeIn(now)].map((pattern) => pattern.replace(/\{[\w-]+\}/g, '{}')).join(' > '));
  for (const { from, to } of MOVED_PATHS) {
    const pattern = [from, to].map((one) => one.replace(/:\w+/g, '{}').replace('/*', '/…')).join(' > ');
    assert.ok(written.includes(pattern), pattern);
  }
});

test('the former address of a content type leads to its key, and an unknown one to "not found"', async () => {
  const { GET } = source(`app/${FORMER_TYPES}`);
  const go = async (path, session = SESSION) => {
    api(({ path: asked }) => {
      if (asked === '/auth/session') return session;
      if (asked === '/content/metaobject-definitions/t1/detail') return { id: 't1', type: 'recipe' };
      if (asked === '/content/metaobject-definitions/t2/detail') return { id: 't2', type: 'create' };
      throw refuse(404, { code: 'not_found' });
    });
    const [id, ...rest] = path.split('/');
    const answer = await GET(new Request(`${ORIGIN}/store/a/content/metaobjects/${path}?q=1`), { params: Promise.resolve({ handle: 'a', id, rest }) });
    return [answer.status, answer.headers.get('location')];
  };
  const entries = '/store/a/content/metaobjects/entries';
  const types = '/store/a/settings/custom_data/metaobjects';
  assert.deepEqual(await go('t1'), [308, `${types}/recipe?q=1`]);
  assert.deepEqual(await go('t1/entries'), [308, `${entries}/recipe?q=1`]);
  for (const rest of ['new', 'import', 'e1', 'e1/preview']) assert.deepEqual(await go(`t1/entries/${rest}`), [308, `${entries}/recipe/${rest}?q=1`]);
  // `create` is the screen for a new one.
  assert.deepEqual(await go('t2'), [308, `${types}/t2?q=1`]);
  assert.deepEqual(await go('gone'), [307, `${types}/gone?q=1`]);
  assert.deepEqual(await go('gone/entries/e1'), [307, `${entries}/gone/e1?q=1`]);
  // Asked of the store it is in: with another one open, through the door and back.
  const [, door] = await go('t1/entries', { ...SESSION, storeId: 'id-b' });
  assert.equal(door, `/enter/a?returnPath=${encodeURIComponent('/store/a/content/metaobjects/t1/entries?q=1')}`);
  for (const path of ['gone', 'gone/entries/e1']) assert.ok(await opens((await go(path))[1].split('?')[0]), 'a page that says so');
});

// --- the links ----------------------------------------------------------------------

/** Doors: their whole job is to lead on. */
const DOORS = /^\/(enter\/[^/]+|logout|login|dashboard\/[^/]+\/stores\/[^/]+\/login|store\/[^/]+\/settings)$/;
const HELPERS = ['authPaths', 'accountPaths', 'organizationPaths', 'storePaths', 'settingsPaths', 'developerPaths', 'partnerPaths'];
const sources = ['app', 'components', 'lib'].flatMap((folder) =>
  readdirSync(join(WEB, folder), { recursive: true })
    .filter((file) => /\.tsx?$/.test(file) && !file.startsWith('storefront/'))
    .map((file) => ({ file: `${folder}/${file}`, text: readFileSync(join(WEB, folder, file), 'utf8') })));

/** What a menu of the shop may name. */
const THE_SHOPS_SEARCH = '/search';

/** Every address the admin links to: by a helper, or written out in a link or a jump. */
function links() {
  const found = new Map();
  const add = (address, file) => {
    const path = address.split(/[?#]/)[0];
    if (/^\/(?!\/)/.test(path)) found.set(path, file);
  };
  for (const { file, text } of sources) {
    for (const [, group, name] of text.matchAll(new RegExp(`\\b(${HELPERS.join('|')})\\.(\\w+)\\(`, 'g'))) {
      const helper = contracts[group][name];
      assert.equal(typeof helper, 'function', `${file}: ${group}.${name}`);
      if (name === 'section') continue;
      add(helper('a', name === 'metaobjectDefinition' ? { id: 'a', type: 'a' } : name === 'stores' || name === 'inventory' || name === 'login' ? undefined : 'a', name === 'bulkEdit' ? ['a'] : 'a', 'a'), file);
    }
    const written = /(?:\b(?:url|href|to|action)=\{?|\b(?:url|href): |\b(?:push|replace|redirect|go|signInUrl)\()(['"`])(\/[^'"`\n]*)\1/g;
    for (const [, , address] of text.matchAll(written)) {
      if (/^\/content\/|^\/auth\/|^\/platform\/[\w-]+\?/.test(address) || address === THE_SHOPS_SEARCH) continue;
      add(address.replace(/\$\{[^}]*\}/g, 'a').replace(/\$\{.*/, ''), file);
    }
  }
  return found;
}

test('no link of ours leads to a redirect or to nothing', async () => {
  const found = links();
  assert.ok(found.size > 60, `the walk still finds the links (${found.size})`);
  const wrong = [];
  for (const [path, file] of found) {
    if (movedAddress(path)) wrong.push(`${file}: ${path} moved to ${movedAddress(path)}`);
    else if (!DOORS.test(path) && !(await opens(path))) wrong.push(`${file}: ${path} opens nothing`);
  }
  assert.deepEqual(wrong, []);
});

test('every row of every menu opens, at an address that stays', async () => {
  const items = [contracts.coreNavigation('a'), contracts.corePartnerNavigation('a')].flat()
    .flatMap(({ items: some }) => some.flatMap((item) => [item, ...(item.children ?? [])]));
  const modules = new Set(contracts.SETTINGS_NAV.flatMap((row) => row.modules ?? []));
  const hidden = source('lib/settings-sections.ts').hiddenSettingsSections([], modules, 'a');
  const settings = contracts.SETTINGS_NAV.filter(({ id }) => !hidden.includes(id)).map(({ id }) => ({ path: contracts.settingsPaths.section('a', id) }));
  assert.ok(settings.length > 8);
  assert.ok(items.length > 25);
  for (const { path } of [...items, ...settings]) {
    assert.equal(movedAddress(path), null, path);
    const bare = path.split('?')[0];
    if (!DOORS.test(bare)) assert.ok(await opens(bare), path);
  }
});

// --- the people ----------------------------------------------------------------------

const store = (handle) => ({ id: `id-${handle}`, handle, name: handle, status: 'active' });
const person = (handles, permissions = ['store.read', 'store.settings.read', 'organization.users.read']) =>
  ({ userId: 'u', storeId: null, locale: 'en', permissions, stores: handles.map(store) });
const PEOPLE = {
  'signed out': () => null,
  'one store': () => person(['a']),
  'two stores': () => person(['a', 'b']),
  'somebody else’s': () => person(['z']),
  superadmin: () => person([], ['platform.stores.read']),
};

/** Follows an address as a browser does, through the shipped middleware, doors and pages. */
async function follow(address, session) {
  let scoped = session;
  api(({ method, path, body }) => {
    if (path === '/auth/session') return scoped;
    if (path === '/auth/session/store' || (method === 'POST' && body?.storeId)) scoped = { ...scoped, storeId: body.storeId };
    if (path === '/auth/organization') return { id: 'o1' };
    if (path === '/auth/organization/users') return { people: [{ userId: 'a', stores: [] }], invitations: [], roles: [], stores: [] };
    if (path === '/auth/organization/roles') return ROLES;
    if (path === '/partners/o1/stores') return ['a', 'b'].map((handle) => ({ id: `r-${handle}`, storeId: `id-${handle}`, storeHandle: handle }));
    if (path.startsWith('/partners/') || path === '/auth/store-profile') throw refuse(403);
    return [];
  });
  const visited = [];
  let next = address;
  for (;;) {
    // Back at an address is no circle once the session has moved into a store.
    const here = `${next} in ${scoped?.storeId ?? 'none'}`;
    assert.ok(!visited.includes(here), `in a circle: ${[...visited, here].join(' > ')}`);
    visited.push(here);
    const passed = visit(next, session !== null);
    if (passed.to) { next = passed.to; continue; }
    const url = new URL(next, ORIGIN);
    const file = servedBy(url.pathname);
    const parts = url.pathname.split('/').slice(1);
    if (!file) return { at: next, visited, found: false };
    const params = {};
    file.split('/').slice(0, -1).forEach((part, at) => {
      const name = /^\[+(\.\.\.)?(\w+)\]+$/.exec(part);
      if (name) params[name[2]] = name[1] ? parts.slice(at) : parts[at];
    });
    const asked = { params: Promise.resolve(params), searchParams: Promise.resolve(Object.fromEntries(url.searchParams)) };
    try {
      if (file.endsWith('route.ts')) {
        const answer = await source(`app/${file}`).GET(new Request(url), asked);
        const to = answer.headers.get('location');
        assert.ok(to, `${next} leads somewhere`);
        next = to;
        continue;
      }
      // The frame of a store decides who may be in it, before the page.
      if (parts[0] === 'store' && !scoped?.stores.some(({ handle }) => handle === parts[1])) {
        next = `/?returnPath=${encodeURIComponent(`/store/${parts[1]}`)}`;
        continue;
      }
      if (['', 'lookup', 'store-create'].includes(parts[0]) || file === SETTINGS || file === CATCH_ALL) await source(`app/${file}`).default(asked);
      return { at: next, visited, found: true, scoped: scoped?.storeId ?? null };
    } catch (error) {
      if (missing(error)) return { at: next, visited, found: false };
      if (!error.redirectTo) throw error;
      next = error.redirectTo;
    }
  }
}

const back = (address) => `/lookup?returnPath=${encodeURIComponent(address)}`;
const STORE_A = '/store/a/settings/general';
const DOOR = '/dashboard/o1/stores/id-a/login';
const ENDS = {
  'signed out': { '/': '/lookup', '/store/a': back('/store/a'), [STORE_A]: back(STORE_A), [DOOR]: back(DOOR), '/create-store': back('/store-create') },
  'one store': { '/': '/store/a', '/store/a': '/store/a', '/store/a/settings/roles': '/store/a/settings/organization-account/roles', [DOOR]: '/store/a', '/create-store': '/store-create' },
  'two stores': { '/': '/', '/store/b': '/store/b', '/?returnPath=%2Fstore%2Fb': '/store/b', [DOOR]: '/store/a' },
  'somebody else’s': { '/store/a': `/?returnPath=${encodeURIComponent('/store/a')}`, [STORE_A]: `/?returnPath=${encodeURIComponent('/store/a')}`, [DOOR]: '/dashboard/o1/stores/id-a' },
  superadmin: { '/': '/', '/platform': '/platform', '/store/a': `/?returnPath=${encodeURIComponent('/store/a')}`, [DOOR]: '/dashboard/o1/stores/id-a' },
};

for (const [who, make] of Object.entries(PEOPLE)) {
  test(`${who}: every way ends at a screen, and never in a circle`, async () => {
    for (const [from, to] of Object.entries(ENDS[who])) assert.equal((await follow(from, make())).at, to, `${who}: ${from}`);
    const everywhere = [...rows.map(({ reference }) => codeIn(reference)), ...former.map(([old]) => codeIn(old).replace('type-id', 'id'))];
    for (const pattern of everywhere) await follow(sample(pattern).replaceAll('/organization/a', '/organization/o1'), make());
  });
}

test('the door from an organization scopes the session, and opens only what is on both lists', async () => {
  assert.equal((await follow(DOOR, person(['a', 'b']))).scoped, 'id-a');
  for (const wrong of ['/dashboard/o1/stores/id-c/login', '/dashboard/o2/stores/id-a/login']) {
    // The store's page, which asks the API and finds none for them.
    const end = await follow(wrong, person(['a', 'b']));
    assert.deepEqual([end.at, end.scoped ?? null], [wrong.replace('/login', ''), null]);
  }
  const { GET } = source('app/dashboard/[orgId]/stores/[storeId]/login/route.ts');
  const looked = await GET(new Request(`${ORIGIN}${DOOR}`, { headers: { 'next-router-prefetch': '1' } }), { params: Promise.resolve({ orgId: 'o1', storeId: 'id-a' }) });
  assert.equal(looked.status, 204, 'a list on the screen opens nothing');
});

test('a new store is opened in one’s own organization only', async () => {
  assert.equal((await follow('/store-create/organization/o1', person(['a']))).found, true);
  assert.equal((await follow('/store-create/organization/o2', person(['a']))).found, false);
});

test('the address to come back to is one of ours', async () => {
  for (const bad of ['//elsewhere.test', 'https://elsewhere.test/store/a', '/\\elsewhere.test', '/store/b']) {
    assert.equal((await follow(`/enter/a?returnPath=${encodeURIComponent(bad)}`, person(['a', 'b']))).at, '/store/a', bad);
  }
});
