/**
 * apps/api · tests/connected-settings.e2e.test.mjs
 * The theme editor and custom content over HTTP: what its pickers offer, a
 * template previewed on a chosen entry, a setting connected to a field and
 * published, and what a visitor sees when the field, the entry or the type is
 * taken away.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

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

test('an entry that is deleted leaves the page standing', { skip }, async () => {
  await published({ dish: 'pie', dishes: ['pie', 'soup'], heading: `{{ metaobjects.${DISH}.pie.name.value }}` });
  assert.match(await visit(`/pages/${dish.settings.address}/soup`), /Pie/);
  await ok('DELETE', `/content/metaobjects/${pie.id}`);
  assert.equal(await visit(`/pages/${dish.settings.address}/soup`), 'Before|||Soup,');
  assert.ok(draft.id);
});
