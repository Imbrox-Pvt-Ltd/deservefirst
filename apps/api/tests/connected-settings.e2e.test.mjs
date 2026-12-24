/**
 * apps/api · tests/connected-settings.e2e.test.mjs
 * The theme editor and custom content over HTTP: what its pickers offer, a
 * template previewed on a chosen entry, a setting connected to a field and
 * published, and what a visitor sees when the field, the entry or the type is
 * renamed or taken away.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !(OWN_API_WANTED && /^(mysql|mariadb):/.test(process.env.DATABASE_URL)) && `needs ${OWN_API_NEEDS}, on MySQL`;
const [DISH, SECRET] = [`dish_${run}`, `secret_${run}`];

let api;
let ask;
let owner;
let dish;
let pie;
let draft;
let themeId;

const ok = async (method, path, body) => {
  const answer = await owner.admin(method, path, body);
  if (answer.status === 429) {
    await new Promise((resolve) => setTimeout(resolve, answer.errors[0].params.seconds * 1000));
    return ok(method, path, body);
  }
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const text = (key) => ({ key, name: key.toUpperCase(), type: 'single_line_text' });
const typeOf = (type, fields) =>
  ok('POST', '/content/metaobject-definitions', {
    type, name: type, displayNameKey: 'name', fields: [text('name'), ...fields], settings: { hasPages: true, address: type.replaceAll('_', '-') },
  });
const entryOf = (type, values, more = {}) => ok('POST', '/content/metaobjects', { definitionId: type.id, values, status: 'published', ...more });
const pick = async (query) => (await ok('GET', `/storefront/editor/resources?${new URLSearchParams(query)}`)).matches;
const handles = async (query) => (await pick(query)).map(({ handle }) => handle);
const visit = async (path) => {
  const { status, body } = await ask('acme-us.localhost', path);
  assert.equal(status, 200, `${path}: ${body.slice(0, 200)}`);
  return /\[one ([\s\S]*?)\]/.exec(body)?.[1];
};

const SECTION = `[one {{ section.settings.heading }}|{{ section.settings.other }}|{{ section.settings.dish.name }}|{% for one in section.settings.dishes %}{{ one.name }},{% endfor %}]
(by handle {{ metaobjects.${DISH}.tart.name }})
{% schema %}${JSON.stringify({
    name: 'One',
    settings: [
      { type: 'text', id: 'heading', label: 'Heading', default: 'Default' },
      // As a theme made elsewhere writes it.
      { type: 'text', id: 'other', label: 'Other', default: '{{ metaobject.note.value }}' },
      { type: 'metaobject', id: 'dish', label: 'Dish', metaobject_type: DISH },
      { type: 'metaobject_list', id: 'dishes', label: 'Dishes', metaobject_type: DISH },
    ],
  })}{% endschema %}`;
const FILES = {
  'sections/one.liquid': SECTION,
  [`templates/metaobject/${DISH}.json`]: JSON.stringify({ sections: { a: { type: 'one', settings: { heading: 'Before' } } }, order: ['a'] }),
  [`templates/metaobject-list/${DISH}.grid.json`]: JSON.stringify({ sections: { a: { type: 'one', settings: {} } }, order: ['a'] }),
};
const TEMPLATE = `templates/metaobject/${DISH}.json`;

const opened = (more = {}) => ok('GET', `/storefront/editor?${new URLSearchParams({ themeId, template: TEMPLATE, ...more })}`);
const change = async (settings) => {
  const { version } = await opened();
  return ok('POST', '/storefront/editor/edit', {
    themeId, templatePath: TEMPLATE, expectedVersion: version, action: { kind: 'update_settings', sectionId: 'a', settings },
  });
};
const published = async (settings) => {
  await change(settings);
  await ok('POST', '/storefront/editor/publish', { themeId });
};

before(async () => {
  if (skip) return;
  api = await startOwnApi('_tconnect', { MAIL_TRANSPORT: 'memory', DF_PAGE_CACHE_TTL: '0' });
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: THERE });
  await entryOf(await typeOf(SECRET, []), { name: 'NEXT DOOR' }, { handle: 'a-secret' });
  await ok('POST', '/auth/switch-store', { storeId: HERE });
  await ok('PUT', '/storefront/access', { state: 'open' });
  dish = await typeOf(DISH, [text('note'), { key: 'colour', name: 'Colour', type: 'color' }, { key: 'body', name: 'Body', type: 'rich_text' }]);
  pie = await entryOf(dish, { name: '<b>Pie</b>', note: 'Warm' }, { handle: 'pie' });
  await entryOf(dish, { name: 'Soup' }, { handle: 'soup' });
  draft = await entryOf(dish, { name: 'DRAFT' }, { handle: 'a-draft', status: 'draft' });
  themeId = await owner.wear(FILES);
});
after(() => api?.stop());

test('a picker finds types, entries and fields of this store, and marks what visitors cannot see', { skip }, async () => {
  assert.deepEqual(await handles({ type: 'content_type', q: DISH }), [DISH]);
  assert.deepEqual(await handles({ type: 'content_type', handles: `${SECRET},${DISH}` }), [DISH]);
  assert.deepEqual((await pick({ type: 'entry', of: DISH })).map(({ handle, published: seen }) => [handle, seen]).sort(), [['a-draft', false], ['pie', true], ['soup', true]]);
  assert.deepEqual(await handles({ type: 'entry', of: SECRET }), []);
  assert.deepEqual(await handles({ type: 'entry', handles: `${DISH}/pie,${SECRET}/a-secret` }), [`${DISH}/pie`]);
  assert.deepEqual(await handles({ type: 'entry', of: DISH, handles: 'soup,gone,pie' }), ['soup', 'pie']);
  assert.deepEqual(await handles({ type: 'content_field', of: DISH, fits: 'text' }), ['name', 'note']);
  assert.deepEqual(await handles({ type: 'content_field', of: DISH, fits: 'color' }), ['colour']);
  assert.deepEqual(await handles({ type: 'content_field', of: DISH, kinds: 'rich_text' }), ['body']);
  assert.deepEqual(await handles({ type: 'content_field', of: SECRET }), []);
  assert.equal((await owner.admin('GET', '/storefront/editor/resources?type=metaobject_entries')).status, 422);
});

test('a list template of a type is offered for that type only', { skip }, async () => {
  assert.deepEqual((await ok('GET', `/storefront/editor/templates?type=metaobject-list&of=${DISH}`)).suffixes, ['grid']);
  assert.deepEqual((await ok('GET', '/storefront/editor/templates?type=metaobject-list&of=other')).suffixes, []);
});

test('a template is previewed on the entry that was chosen, and a draft through a signed link', { skip }, async () => {
  const at = async (resource) => (await opened({ resource })).preview;
  assert.match((await at('soup')).url, /\/soup\b/);
  const hidden = await at('a-draft');
  assert.equal(hidden.hidden, true);
  const { pathname, search, hostname } = new URL(hidden.url);
  assert.match((await ask(hostname, pathname + search)).body, /DRAFT/);
  assert.equal((await ask(hostname, pathname)).status, 404, 'and nobody without the link');
  assert.match((await at('gone')).url, /\/(pie|soup)\b/, 'one that is gone gives way to another');
});

test('a field shows on the page of each entry, escaped, and the fixed value where it is empty', { skip }, async () => {
  assert.equal(await visit(`/pages/${dish.settings.address}/pie`), 'Before|Warm||', 'the default an uploaded theme brought');
  await published({ heading: '{{ metaobject.name.value }}', 'heading:fixed': 'Before', dish: 'soup', dishes: ['pie', 'a-draft', 'gone', 'soup'] });
  assert.equal(await visit(`/pages/${dish.settings.address}/pie`), '&lt;b&gt;Pie&lt;/b&gt;|Warm|Soup|<b>Pie</b>,Soup,');
  await published({ heading: 'Note: {{ metaobject.note.value }}' });
  assert.match(await visit(`/pages/${dish.settings.address}/pie`), /^Note: Warm\|/);
  assert.match(await visit(`/pages/${dish.settings.address}/soup`), /^Before\|\|/);
  await published({ heading: 'Before' });
  const { sections } = await opened();
  assert.equal('heading:fixed' in sections[0].settings, false);
  assert.match(await visit(`/pages/${dish.settings.address}/pie`), /^Before\|/);
});

test('an entry of another store, a draft and a type closed to themes never show', { skip }, async () => {
  const names = { heading: `{{ metaobjects.${SECRET}.a-secret.name.value }}{{ metaobjects.${DISH}.a-draft.name.value }}`, 'heading:fixed': 'Before', dish: 'a-draft' };
  await published(names);
  assert.match(await visit(`/pages/${dish.settings.address}/pie`), /^Before\|Warm\|\|/);

  const other = await typeOf(`side_${run}`, []);
  await entryOf(other, { name: 'SIDE' }, { handle: 'side' });
  await published({ heading: `{{ metaobjects.${other.type}.side.name.value }}` });
  assert.match(await visit(`/pages/${dish.settings.address}/pie`), /^SIDE\|/);
  await ok('PATCH', `/content/metaobject-definitions/${other.id}`, { version: other.version, settings: { ...other.settings, onStorefront: false } });
  assert.match(await visit(`/pages/${dish.settings.address}/pie`), /^Before\|/);
});

/** Renamed without a redirect: a theme follows all the same. */
const renamed = async (entry, handle, more = {}) =>
  ok('PATCH', `/content/metaobjects/${entry.id}`, { version: entry.version, handle, createRedirect: false, ...more });
/** What a visitor gets of the entry a theme calls `tart`: by a connected setting, a picker, a list and Liquid. */
const shown = async (at = dish.settings.address) => {
  const { status, body } = await ask('acme-us.localhost', `/pages/${at}/soup`);
  assert.equal(status, 200, body.slice(0, 200));
  const [, one, byHandle] = /\[one ([\s\S]*?)\]\s*\(by handle ([\s\S]*?)\)/.exec(body);
  return [...one.split('|').filter((_, index) => index !== 1), byHandle];
};
const TART = { heading: `{{ metaobjects.${DISH}.tart.name.value }}`, 'heading:fixed': 'Before', dish: 'tart', dishes: ['tart', 'soup'] };
const GONE = ['Before', '', 'Soup,', ''];

test('a renamed entry is followed by settings, connected settings, Liquid, the picker and the preview', { skip }, async () => {
  let tart = await entryOf(dish, { name: 'Tart' }, { handle: 'tart' });
  await published(TART);
  const everywhere = ['Tart', 'Tart', 'Tart,Soup,', 'Tart'];
  assert.deepEqual(await shown(), everywhere);

  tart = await renamed(tart, 'cake');
  assert.deepEqual(await shown(), everywhere);
  assert.equal((await ask('acme-us.localhost', `/pages/${dish.settings.address}/tart`)).status, 404, 'an address is not a setting: that takes a redirect');
  tart = await renamed(tart, 'gateau');
  assert.deepEqual(await shown(), everywhere, 'renamed twice');
  assert.deepEqual((await pick({ type: 'entry', of: DISH, handles: 'tart,soup' })).map(({ handle, now }) => [handle, now]), [['tart', 'gateau'], ['soup', undefined]]);
  assert.deepEqual((await pick({ type: 'entry', handles: `${DISH}/cake` })).map(({ handle, now }) => [handle, now]), [[`${DISH}/cake`, `${DISH}/gateau`]]);
  assert.match((await opened({ resource: 'tart' })).preview.url, /\/gateau\b/);

  // Whoever has the name today is meant by it, and a draft shows nothing.
  const next = await entryOf(dish, { name: 'Another' }, { handle: 'tart', status: 'draft' });
  assert.deepEqual(await shown(), GONE);
  await ok('PATCH', `/content/metaobjects/${next.id}`, { version: next.version, status: 'published' });
  assert.deepEqual(await shown(), ['Another', 'Another', 'Another,Soup,', 'Another']);
  await ok('DELETE', `/content/metaobjects/${next.id}`);
  assert.deepEqual(await shown(), everywhere, 'and when it is gone, the one from before');
  await ok('DELETE', `/content/metaobjects/${tart.id}`);
  assert.deepEqual(await shown(), GONE);
});

test('an entry keeps its handle when the old one cannot be recorded', { skip }, async () => {
  const kept = await entryOf(dish, { name: 'Kept' }, { handle: 'kept' });
  const pool = await createMysqlPool(api.database);
  await pool.query('RENAME TABLE earlier_handles TO earlier_handles_away');
  try {
    const answer = await owner.admin('PATCH', `/content/metaobjects/${kept.id}`, { version: kept.version, handle: 'moved' });
    assert.equal(answer.status, 500);
  } finally {
    await pool.query('RENAME TABLE earlier_handles_away TO earlier_handles');
    await pool.end();
  }
  const after = await ok('GET', `/content/metaobjects/${kept.id}`);
  assert.deepEqual([after.handle, after.version], ['kept', kept.version]);
  assert.equal((await renamed(kept, 'moved')).handle, 'moved');
  await ok('DELETE', `/content/metaobjects/${kept.id}`);
});

test('a type whose name and address change is the same type to a theme', { skip }, async () => {
  const tart = await entryOf(dish, { name: 'Tart' }, { handle: 'tart' });
  const { version } = await ok('GET', `/content/metaobject-definitions/${dish.id}`);
  dish = await ok('PATCH', `/content/metaobject-definitions/${dish.id}`, { version, name: 'Course', settings: { ...dish.settings, address: `course-${run}` } });
  assert.equal(dish.type, DISH);
  assert.deepEqual(await shown(`course-${run}`), ['Tart', 'Tart', 'Tart,Soup,', 'Tart']);
  assert.deepEqual(await handles({ type: 'entry', of: DISH, handles: 'tart' }), ['tart']);
  assert.match((await opened({ resource: 'tart' })).preview.url, new RegExp(`/course-${run}/tart\\b`));
  await ok('DELETE', `/content/metaobjects/${tart.id}`);
});

/**
 * Waits for cms/types-apps, which holds the import of entries (lane G) and the
 * bulk edits of lane B: `/content/bulk-edits` and `/content/entry-imports`.
 * Set to false once that branch is merged here.
 */
const WAITS = 'waits for the bulk edits and the import of cms/types-apps';

test('a bulk edit and an import keep a renamed entry where a theme finds it', { skip: skip || WAITS }, async () => {
  let tart = await renamed(await entryOf(dish, { name: 'Tart' }, { handle: 'tart' }), 'cake');
  await published(TART);
  await ok('POST', '/content/bulk-edits', { kind: 'entry', action: 'set', items: [{ id: tart.id, version: tart.version }], field: 'name', value: 'By bulk edit' });
  assert.deepEqual(await shown(), ['By bulk edit', 'By bulk edit', 'By bulk edit,Soup,', 'By bulk edit']);

  const settled = async (id) => {
    for (const end = Date.now() + 60_000; Date.now() < end; await new Promise((resolve) => setTimeout(resolve, 200))) {
      const now = await ok('GET', `/content/entry-imports/${id}/detail`);
      if (!now.busy) return now;
    }
    throw new Error('the import did not finish');
  };
  const imported = async (csv) => {
    const seen = await settled((await ok('POST', `/content/metaobject-definitions/${dish.id}/imports`, { csv, fileName: 'dishes.csv' })).id);
    await ok('POST', `/content/entry-imports/${seen.id}/confirm`, { version: seen.version });
    return settled(seen.id);
  };
  assert.equal((await imported('handle,name\ncake,By import\n')).updatedRows, 1);
  assert.deepEqual(await shown(), ['By import', 'By import', 'By import,Soup,', 'By import']);

  // An import finds entries by the handle they have now, so the old one makes a new entry.
  assert.equal((await imported('handle,name,status\ntart,New,published\n')).createdRows, 1);
  assert.deepEqual(await shown(), ['New', 'New', 'New,Soup,', 'New']);
  tart = await ok('GET', `/content/metaobjects/${tart.id}`);
  assert.equal(tart.handle, 'cake');
});

test('an entry that is deleted leaves the page standing', { skip }, async () => {
  await published({ dish: 'pie', dishes: ['pie', 'soup'], heading: `{{ metaobjects.${DISH}.pie.name.value }}` });
  assert.match(await visit(`/pages/${dish.settings.address}/soup`), /Pie/);
  await ok('DELETE', `/content/metaobjects/${pie.id}`);
  assert.equal(await visit(`/pages/${dish.settings.address}/soup`), 'Before|||Soup,');
  assert.ok(draft.id);
});
