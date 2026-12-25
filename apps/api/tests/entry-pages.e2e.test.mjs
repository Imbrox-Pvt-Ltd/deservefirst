/**
 * apps/api · tests/entry-pages.e2e.test.mjs
 * The public pages of content types: an entry, the list of a type, its feed,
 * the sitemap, search, and what each says to search engines.
 *
 * Asked as a visitor asks, of the API as it is deployed, so a page kept from
 * before a change would show here.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { createMysqlPool } from '../dist/core/database/mysql-executor.js';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let owner;
const here = 'acme-us.localhost';
const there = 'acme-in.localhost';

const ok = async (method, path, body, call = owner) => {
  const answer = await call.admin(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 600)}`);
  return answer.data;
};
const visit = (path, options) => ask(here, path, options);
const typeOf = (key, name, fields, settings = {}) =>
  ok('POST', '/content/metaobject-definitions', {
    type: key, name,
    fields: Object.entries(fields).map(([field, type]) => ({ key: field, name: field, type })),
    settings: { hasPages: true, address: `${key.replaceAll('_', '-')}`, ...settings },
  });
const entryOf = (type, values, more = {}) =>
  ok('POST', '/content/metaobjects', { definitionId: type.id, values, status: 'published', ...more });
const patchEntry = async (id, change) => {
  const { entry } = await ok('GET', `/content/metaobjects/${id}/detail`);
  return ok('PATCH', `/content/metaobjects/${id}`, { version: entry.version, ...change });
};
const jsonLd = (html) =>
  [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)].map(([, json]) => JSON.parse(json));
const said = (html, type) => jsonLd(html).find((one) => one['@type'] === type);


before(async () => {
  if (skip) return;
  api = await startOwnApi('_epages', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  ask = askerOf(api);
  owner = await merchantOf(ask, { storeId: HERE });
  for (const storeId of [THERE, HERE]) {
    await ok('POST', '/auth/switch-store', { storeId });
    await ok('PUT', '/storefront/access', { state: 'open' });
    await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'], timeZone: 'America/New_York' });
  }
});
after(async () => { await api?.stop(); });

const RECIPE = {
  name: 'single_line_text', summary: 'multi_line_text', prep_minutes: 'integer', servings: 'integer', steps: 'rich_text',
};

test('an entry and the list of its type each have a page, in this store only', { skip }, async () => {
  const type = await typeOf(`dish_${run}`, 'Dish', RECIPE, { listTitle: 'All our dishes', seoDescriptionKey: 'summary' });
  const { address } = type.settings;
  const pie = await entryOf(type, { name: 'Apple <b>pie</b>', summary: 'Warm & sweet.', steps: '<p>Bake it.</p>' });
  await entryOf(type, { name: 'Hidden stew' }, { status: 'draft' });
  await entryOf(type, { name: 'Coming cake' }, { publishedAt: '2099-01-01T00:00:00Z' });

  const list = await visit(`/pages/${address}`);
  assert.equal(list.status, 200);
  assert.match(list.body, /All our dishes/);
  assert.ok(list.body.includes(`/pages/${address}/${pie.handle}`));
  assert.doesNotMatch(list.body, /Hidden stew|Coming cake|@acme\.test/);

  const page = await visit(`/pages/${address}/${pie.handle}`);
  assert.equal(page.status, 200);
  assert.match(page.body, /Apple &lt;b&gt;pie&lt;\/b&gt;/);
  assert.match(page.body, /Bake it\./);
  assert.match(page.body, /<meta name="description" content="Warm &amp; sweet\./);
  assert.match(page.body, new RegExp(`<link rel="canonical" href="[^"]*/pages/${address}/${pie.handle}"`));
  assert.match(page.body, /hreflang="fr/);
  assert.doesNotMatch(page.body, /@acme\.test/);

  for (const path of ['hidden-stew', 'coming-cake', 'nothing', `${pie.handle}/more`]) {
    assert.equal((await visit(`/pages/${address}/${path}`)).status, 404, path);
  }
  assert.equal((await visit('/pages/not-a-type/pie')).status, 404);
  assert.equal((await ask(there, `/pages/${address}`)).status, 404);
  assert.equal((await ask(there, `/pages/${address}/${pie.handle}`)).status, 404);
});

test('the names of a type and of its fields are read in the language of the page', { skip }, async () => {
  const type = await typeOf(`names_${run}`, `Dish ${run}`, { name: 'single_line_text', summary: 'multi_line_text' });
  const { address } = type.settings;
  const one = await entryOf(type, { name: 'Soup', summary: 'Warm.' });
  const path = `/content/metaobject-definitions/${type.id}`;
  const read = async () => (await ok('GET', `${path}/translations?locale=fr-FR`)).entries;
  assert.deepEqual((await read()).map(({ field, source }) => [field, source]), [
    ['name', `Dish ${run}`], ['fields.name', 'name'], ['fields.summary', 'summary'],
  ]);
  const long = await owner.admin('PATCH', `${path}/translations`, { locale: 'fr-FR', values: { name: 'x'.repeat(256) } });
  assert.deepEqual([long.status, long.errors[0].reason], [422, 'error.tooLong']);

  const before = await visit(`/fr-fr/pages/${address}`);
  assert.match(before.body, new RegExp(`Dish ${run}`));
  await ok('PATCH', `${path}/translations`, { locale: 'fr-FR', values: { name: `Plat ${run}`, 'fields.summary': `Résumé ${run}` } });
  const list = await visit(`/fr-fr/pages/${address}`);
  assert.match(list.body, new RegExp(`<h1[^>]*>\\s*Plat ${run}`));
  assert.doesNotMatch(list.body, new RegExp(`Dish ${run}`));
  assert.match((await visit(`/fr-fr/pages/${address}/${one.handle}`)).body, new RegExp(`Résumé ${run}`));
  assert.doesNotMatch((await visit(`/pages/${address}`)).body, new RegExp(`Plat ${run}`));

  // The original changed, so what was made from it needs another look.
  const { version, fields } = await ok('GET', `${path}/detail`);
  await ok('PATCH', path, { version, fields: fields.map((field) => (field.key === 'summary' ? { ...field, name: 'In short' } : field)) });
  assert.deepEqual((await read()).filter(({ outdated }) => outdated).map(({ field }) => field), ['fields.summary']);
  const { version: next } = await ok('GET', `${path}/detail`);
  await ok('PATCH', path, { version: next, settings: { translatable: false } });
  assert.deepEqual(await read(), []);
  assert.match((await visit(`/fr-fr/pages/${address}`)).body, new RegExp(`Dish ${run}`));
});

test('an entry whose address has a space opens under it, and its page keeps one address', { skip }, async () => {
  const type = await typeOf(`spaced_${run}`, 'Spaced', RECIPE);
  const one = await entryOf(type, { name: 'Old soup' });
  // No screen makes such an address any more; stores have them from before.
  const pool = await createMysqlPool(api.database);
  await pool.query('UPDATE metaobject_entries SET handle = ? WHERE id = ?', ['old soup', one.id]).finally(() => pool.end());
  // Saved once, so that nothing kept from before is asked.
  await patchEntry(one.id, { values: { name: 'Older soup' } });
  const path = `/pages/${type.settings.address}/old%20soup`;
  assert.ok((await visit(`/pages/${type.settings.address}`)).body.includes(path));
  const page = await visit(path);
  assert.equal(page.status, 200);
  assert.match(page.body, new RegExp(`<link rel="canonical" href="[^"]*${path}"`));
});

test('a page with a template of its own is shown without a text', { skip }, async () => {
  const make = (templateSuffix) => ok('POST', '/content/pages', { title: `Drawn ${run}`, body: '', templateSuffix });
  const show = (page) => owner.admin('POST', `/content/pages/${page.id}/status`, { status: 'published', version: page.version });
  const drawn = await make('wide');
  assert.equal((await show(drawn)).status, 200);
  const plain = await show(await make(null));
  assert.deepEqual([plain.status, plain.errors[0].reason], [422, 'cms.body.required']);
});

test('a scheduled entry is on kept pages the moment it is due', { skip }, async () => {
  const type = await typeOf(`due_${run}`, 'Due', RECIPE);
  const due = Date.now() + 6000;
  const cake = await entryOf(type, { name: 'Punctual cake' }, { publishedAt: new Date(due).toISOString() });
  const list = `/pages/${type.settings.address}`;
  const own = `${list}/${cake.handle}`;
  let kept = false;
  // Asked throughout, so the list is kept while the entry is still hidden.
  while (Date.now() < due - 500) {
    const page = await visit(list);
    assert.doesNotMatch(page.body, /Punctual cake/);
    assert.equal((await visit(own)).status, 404);
    kept ||= page.headers['x-cache'] === 'hit';
    await new Promise((done) => setTimeout(done, 400));
  }
  assert.ok(kept, 'the list was kept, or this proves nothing');
  await new Promise((done) => setTimeout(done, due + 1200 - Date.now()));
  assert.match((await visit(list)).body, /Punctual cake/);
  assert.equal((await visit(own)).status, 200);
});

test('a page is right on the very next visit after a change', { skip }, async () => {
  const type = await typeOf(`fresh_${run}`, 'Fresh', RECIPE);
  const { address } = type.settings;
  const one = await entryOf(type, { name: 'First words' });
  const path = `/pages/${address}/${one.handle}`;
  const texts = async () => (await Promise.all([visit(path), visit(`/pages/${address}`), visit(`/pages/${address}.atom`), visit('/sitemap.xml')]));
  assert.deepEqual((await texts()).map(({ status }) => status), [200, 200, 200, 200]);
  await patchEntry(one.id, { values: { name: 'Second words' } });
  const [page, list, feed] = await texts();
  for (const { body } of [page, list, feed]) {
    assert.match(body, /Second words/);
    assert.doesNotMatch(body, /First words/);
  }
  await patchEntry(one.id, { status: 'draft' });
  const after = await texts();
  assert.equal(after[0].status, 404);
  for (const { body } of after) assert.doesNotMatch(body, /Second words/);
  await patchEntry(one.id, { status: 'published' });
  assert.equal((await visit(path)).status, 200);
  const { version } = await ok('GET', `/content/metaobject-definitions/${type.id}/detail`);
  await ok('PATCH', `/content/metaobject-definitions/${type.id}`, { version, settings: { hasPages: false } });
  assert.deepEqual((await texts()).slice(0, 3).map(({ status }) => status), [404, 404, 404]);
});

test('a long list is read a page at a time, and a page past the end says so', { skip }, async () => {
  const type = await typeOf(`many_${run}`, 'Many', { name: 'single_line_text' }, { order: 'name' });
  const { address } = type.settings;
  for (let n = 10; n < 24; n += 1) await entryOf(type, { name: `Number ${n}` });
  const first = await visit(`/pages/${address}`);
  assert.match(first.body, /Number 21/);
  assert.doesNotMatch(first.body, /Number 22/);
  const second = await visit(`/pages/${address}?page=2`);
  assert.match(second.body, /Number 23/);
  assert.doesNotMatch(second.body, /Number 21/);
  const past = await visit(`/pages/${address}?page=3`);
  assert.equal(past.status, 200);
  assert.doesNotMatch(past.body, /Number \d/);
  assert.match(past.body, /There is nothing on this page\./);
  assert.doesNotMatch(past.body, /Nothing has been published/);
  assert.ok(past.body.includes(`href="/pages/${address}">Back to the first page<`), past.body.slice(0, 3000));
  assert.doesNotMatch(past.body, /\?page=/);
  assert.equal(past.headers['x-robots-tag'], 'noindex, follow');
  // A number above the count of entries is no different.
  assert.equal((await visit(`/pages/${address}?page=15`)).status, 200);
});

test('search and the sitemap name live entries, and a type without pages is in neither', { skip }, async () => {
  const word = `zq${run}`;
  const type = await typeOf(`find_${run}`, 'Find', RECIPE);
  const bare = await typeOf(`bare_${run}`, 'Bare', RECIPE, { hasPages: false, address: null });
  const live = await entryOf(type, { name: `Live ${word}` });
  await entryOf(type, { name: `Draft ${word}` }, { status: 'draft' });
  await entryOf(bare, { name: `Bare ${word}` });
  const { body } = await visit(`/search?q=${word}&type=page`);
  assert.match(body, new RegExp(`Live ${word}`));
  assert.doesNotMatch(body, new RegExp(`(Draft|Bare) ${word}`));
  assert.doesNotMatch((await ask(there, `/search?q=${word}&type=page`)).body, new RegExp(`Live ${word}`));

  const index = (await visit('/sitemap.xml')).body;
  const maps = [...index.matchAll(/<loc>([^<]*)<\/loc>/g)].map(([, loc]) => new URL(loc.replaceAll('&amp;', '&')));
  const found = [];
  for (const url of maps) found.push((await visit(url.pathname + url.search)).body);
  const all = [index, ...found].join('\n');
  assert.ok(all.includes(`/pages/${type.settings.address}/${live.handle}<`));
  assert.ok(all.includes(`/pages/${type.settings.address}<`));
  assert.doesNotMatch(all, new RegExp(`draft-${word}|bare-${word}`));
});

test('search in French finds what an entry says in French, and nothing a visitor may not see', { skip }, async () => {
  const word = `zf${run}`;
  const type = await typeOf(`trouve_${run}`, 'Trouve', { ...RECIPE, tips: 'list.single_line_text', extra: 'single_line_text' });
  const quiet = await typeOf(`muet_${run}`, 'Muet', RECIPE);
  const said = async (query, language = '/fr-fr') => (await visit(`${language}/search?q=${encodeURIComponent(query)}&type=page`)).body;
  const make = async (name, values, more, of = type) => {
    const one = await entryOf(of, { name }, more);
    await ok('PATCH', `/content/metaobjects/${one.id}/translations`, { locale: 'fr-FR', values });
  };
  await make(`Titled ${run}`, { 'values.name': `Tarte ${word}a` });
  await make(`Listed ${run}`, { 'values.name': `Liste ${run}`, 'values.tips': `Farine\nSel ${word}b` });
  await make(`Written ${run}`, { 'values.name': `Texte ${run}`, 'values.steps': `<p>Pétrir <strong>${word}c</strong></p>` });
  await make(`Gone ${run}`, { 'values.name': `Parti ${run}`, 'values.extra': `${word}d` });
  await make(`Drafted ${run}`, { 'values.name': `Brouillon ${word}a` }, { status: 'draft' });
  await make(`Later ${run}`, { 'values.name': `Demain ${word}a` }, { publishedAt: '2099-01-01T00:00:00Z' });
  await make(`Mute ${run}`, { 'values.name': `Muet ${word}a` }, {}, quiet);

  assert.match(await said(`${word}a`), new RegExp(`Tarte ${word}a`));
  assert.match(await said(`${word}a`), new RegExp(`Muet ${word}a`));
  assert.match(await said(`${word}b`), new RegExp(`Liste ${run}`));
  assert.match(await said(`${word}c`), new RegExp(`Texte ${run}`));
  assert.match(await said(`${word}d`), new RegExp(`Parti ${run}`));
  assert.match(await said(`Titled ${run}`), new RegExp(`Tarte ${word}a`), 'the original words still find it');
  assert.doesNotMatch(await said('strong'), new RegExp(`Texte ${run}`), 'markup is not what it says');
  assert.doesNotMatch(await said(`${word}a`), /Brouillon|Demain|Drafted|Later/);
  assert.doesNotMatch(await said(`${word}a`, ''), new RegExp(`Tarte|Titled ${run}`), 'French words find nothing in English');

  // A type closed to other languages or to visitors, and a field taken off its type, say nothing.
  const change = async (id, sent) => {
    const { version } = await ok('GET', `/content/metaobject-definitions/${id}/detail`);
    return ok('PATCH', `/content/metaobject-definitions/${id}`, { version, ...sent });
  };
  await change(quiet.id, { settings: { translatable: false } });
  assert.doesNotMatch(await said(`${word}a`), new RegExp(`Mu[et]+ (${word}a|${run})`));
  await change(type.id, { fields: type.fields.filter(({ key }) => key !== 'extra') });
  assert.doesNotMatch(await said(`${word}d`), new RegExp(`(Parti|Gone) ${run}`));
  await change(type.id, { settings: { onStorefront: false } });
  assert.doesNotMatch(await said(`${word}a`), new RegExp(`Tarte ${word}a`));
});

test('a type says what it is to search engines only while its fields fit', { skip }, async () => {
  const recipe = await typeOf(`recipe_${7000 + Math.floor(Math.random() * 1000)}`, 'Recipe', { ...RECIPE, ingredients: 'multi_line_text' });
  const soup = await entryOf(recipe, { name: 'Soup', steps: '<p>Boil it.</p>', prep_minutes: 20, servings: 4 });
  const told = said((await visit(`/pages/${recipe.settings.address}/${soup.handle}`)).body, 'Recipe');
  assert.deepEqual([told.name, told.prepTime, told.recipeYield, told.recipeInstructions], ['Soup', 'PT20M', 4, 'Boil it.']);
  assert.equal('cookTime' in told || 'recipeIngredient' in told, false);

  const faq = await typeOf(`faq_${7000 + Math.floor(Math.random() * 1000)}`, 'Question', { question: 'single_line_text', answer: 'rich_text' });
  const why = await entryOf(faq, { question: 'Why?', answer: '<p>Because.</p>' });
  const unanswered = await entryOf(faq, { question: 'When?' });
  const asked = said((await visit(`/pages/${faq.settings.address}/${why.handle}`)).body, 'FAQPage');
  assert.equal(asked.mainEntity[0].acceptedAnswer.text, 'Because.');
  assert.equal(said((await visit(`/pages/${faq.settings.address}/${unanswered.handle}`)).body, 'FAQPage'), undefined);
});

test('a feed holds the newest live entries, whole, with nobody’s address', { skip }, async () => {
  const type = await typeOf(`news_${run}`, 'News', RECIPE);
  await entryOf(type, { name: 'Out now', steps: '<p>All of it.</p>' });
  await entryOf(type, { name: 'Not yet' }, { publishedAt: '2099-01-01T00:00:00Z' });
  const feed = await visit(`/pages/${type.settings.address}.atom`);
  assert.equal(feed.status, 200);
  assert.match(feed.headers['content-type'], /atom\+xml/);
  assert.match(feed.body, /Out now[\s\S]*All of it\./);
  assert.doesNotMatch(feed.body, /Not yet|@acme\.test/);
  assert.match((await visit(`/pages/${type.settings.address}`)).body, /application\/atom\+xml[^>]*\/pages\/news-/);
  assert.equal((await visit('/pages/nothing-here.atom')).status, 404);
});

test('a private store shows none of it', { skip }, async () => {
  const type = await typeOf(`shut_${run}`, 'Shut', RECIPE);
  const one = await entryOf(type, { name: 'Between us' });
  const paths = [`/pages/${type.settings.address}`, `/pages/${type.settings.address}/${one.handle}`, `/pages/${type.settings.address}.atom`, '/search?q=between'];
  await ok('PUT', '/storefront/access', { state: 'private' });
  try {
    for (const path of paths) assert.doesNotMatch((await visit(path)).body, /Between us/, path);
  } finally {
    await ok('PUT', '/storefront/access', { state: 'open' });
  }
  assert.match((await visit(paths[1])).body, /Between us/);
});

test('every kind of value is drawn, and nothing hidden is named', { skip }, async () => {
  const other = await typeOf(`near_${run}`, 'Near', { name: 'single_line_text' });
  const seen = await entryOf(other, { name: 'Seen neighbour' });
  const unseen = await entryOf(other, { name: 'Unseen neighbour' }, { status: 'draft' });
  const page = await ok('POST', '/content/pages', { title: 'Linked page', body: '<p>x</p>' });
  await ok('POST', `/content/pages/${page.id}/status`, { version: page.version, status: 'published' });
  const hidden = await ok('POST', '/content/pages', { title: 'Hidden page', body: '<p>x</p>' });
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `all_${run}`, name: 'All',
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text' }, { key: 'when', name: 'When', type: 'date_time' },
      { key: 'link', name: 'Link', type: 'link' }, { key: 'marks', name: 'Marks', type: 'list.single_line_text' },
      { key: 'near', name: 'Near', type: 'list.metaobject_reference', contentTypeId: other.id },
      { key: 'pages', name: 'Pages', type: 'list.page_reference' },
      { key: 'day', name: 'Day', type: 'date' }, { key: 'vegan', name: 'Vegan', type: 'boolean' }, { key: 'tint', name: 'Tint', type: 'color' },
    ],
    settings: { hasPages: true, address: `all-${run}` },
  });
  const one = await entryOf(type, {
    name: 'Whole', when: '2026-07-01T23:00:00Z', link: { text: 'More <i>', url: '/pages/linked-page' }, marks: ['a & b', 'c'],
    day: '2026-12-05', vegan: true, tint: '#aabbcc', near: [seen.id, unseen.id], pages: [page.id, hidden.id],
  });
  for (const path of [`/pages/all-${run}/${one.handle}`, `/pages/all-${run}.atom`]) {
    const { status, body } = await visit(path);
    assert.equal(status, 200);
    const text = body.replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&amp;', '&');
    assert.match(text, /Jul(y)? 1, 2026/, path);
    assert.match(text, /7:00/);
    assert.match(text, /href="[^"]*\/pages\/linked-page"[^>]*>More/);
    assert.match(text, /a &(amp;)? b/);
    assert.match(text, /Dec(ember)? 5, 2026[^]*Yes[^]*#aabbcc/);
    assert.match(text, /Seen neighbour/);
    assert.match(text, /Linked page/);
    assert.doesNotMatch(text, /Unseen neighbour|Hidden page|\[object/);
  }
});

test('an event is told in the store’s own time', { skip }, async () => {
  const type = await typeOf(`event_${7000 + Math.floor(Math.random() * 1000)}`, 'Event', {
    name: 'single_line_text', starts_at: 'date_time', ends_at: 'date_time', location: 'single_line_text',
  });
  const one = await entryOf(type, { name: 'Dinner', starts_at: '2026-07-01T23:00:00Z', location: 'The hall' });
  const told = said((await visit(`/pages/${type.settings.address}/${one.handle}`)).body, 'Event');
  assert.deepEqual([told.startDate, told.location.name, 'endDate' in told], ['2026-07-01T19:00:00-04:00', 'The hall', false]);
});

test('menus lead to a list and to an entry, for as long as a visitor could', { skip }, async () => {
  const type = await typeOf(`menu_${run}`, `Menued ${run}`, RECIPE);
  const one = await entryOf(type, { name: `Dish ${run}` });
  const found = await ok('GET', `/content/menu_link_targets?q=${run}`);
  const target = (kind, id) => found.find((one_) => one_.type === kind && one_.id === id);
  assert.equal(target('content_type', type.id).url, `/pages/${type.settings.address}`);
  assert.equal(target('entry', one.id).url, `/pages/${type.settings.address}/${one.handle}`);

  const menus = await ok('GET', '/content/menus?limit=250');
  const main = menus.find(({ handle }) => handle === 'main-menu');
  const item = (id, title, kind, subjectId) => ({ id, title, target: kind, subjectId, children: [] });
  await ok('PATCH', `/content/menus/${main.id}`, {
    version: main.version, items: [item('m1', 'To the list', 'content_type', type.id), item('m2', 'To the dish', 'entry', one.id)],
  });
  const home = async () => (await visit('/')).body;
  // The seeded theme prints links of its own; the one new stores get prints the menu.
  await owner.wear({});
  assert.match(await home(), new RegExp(`/pages/${type.settings.address}"[^>]*>\\s*(<[^>]*>\\s*)*To the list`));
  assert.match(await home(), /To the dish/);
  await patchEntry(one.id, { handle: `moved-${run}` });
  assert.ok((await home()).includes(`/pages/${type.settings.address}/moved-${run}"`));
  await patchEntry(one.id, { status: 'draft' });
  assert.doesNotMatch(await home(), /To the dish/);
  const { version } = await ok('GET', `/content/metaobject-definitions/${type.id}/detail`);
  await ok('PATCH', `/content/metaobject-definitions/${type.id}`, { version, settings: { onStorefront: false } });
  assert.doesNotMatch(await home(), /To the list/);
});

test('the admin names ten types with pages, and then all of them', { skip }, async () => {
  const rows = async () => (await ok('GET', '/platform/navigation?shell=store')).filter(({ parentId, position }) => parentId === 'content' && position < 0);
  for (let n = 0; n < 11; n += 1) await typeOf(`aa_${n}_${run}`, `Aa ${String(n).padStart(2, '0')}`, RECIPE);
  assert.deepEqual((await rows()).map(({ label }) => label).slice(0, 2), ['Aa 00', 'Aa 01']);
  assert.equal((await rows()).length, 10);
  assert.ok((await rows()).every(({ path }) => /\/content\/metaobjects\/entries\/aa_\d+_\w+$/.test(path)), 'a type opens its entries');
  await ok('POST', '/auth/switch-store', { storeId: THERE });
  try {
    assert.equal((await rows()).length, 0);
  } finally {
    await ok('POST', '/auth/switch-store', { storeId: HERE });
  }
});

test('content switched off for a store takes every page of it away, and on brings them back', { skip }, async () => {
  const type = await typeOf(`off_${run}`, 'Offers', RECIPE);
  const one = await entryOf(type, { name: 'Switched pie' });
  const list = `/pages/${type.settings.address}`;
  const paths = [list, `${list}/${one.handle}`, `${list}.atom`, '/search?q=switched', '/sitemap.xml'];
  const turn = (module, enabled) => owner.admin('PUT', `/platform/store-modules/${module}`, { enabled });

  // The online store is built on content, so content alone cannot go.
  assert.ok((await turn('content', false)).status >= 400);
  assert.equal((await visit(paths[1])).status, 200);
  const off = [];
  try {
    for (const module of ['storefront', 'content']) {
      const { status, text } = await turn(module, false);
      assert.equal(status, 200, text);
      off.unshift(module);
    }
    for (const path of paths) {
      const { status, body } = await visit(path);
      assert.notEqual(status, 200, path);
      assert.doesNotMatch(body, /Switched pie/, path);
    }
    assert.ok((await owner.admin('GET', `/content/metaobjects/${one.id}/detail`)).status >= 400);
  } finally {
    for (const module of off) await turn(module, true);
  }
  assert.match((await visit(paths[1])).body, /Switched pie/);
});
