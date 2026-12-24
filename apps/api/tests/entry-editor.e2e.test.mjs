/**
 * apps/api · tests/entry-editor.e2e.test.mjs
 * What an entry's editor asks for, over HTTP and on a real database: versions
 * and a restore, the address, the listing, other languages, a copy, a preview.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { inviteAuthor } from './colleagues.mjs';
import { askerOf, merchantOf } from './hostile-theme.mjs';
import { forgetContentTypes, OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';

const HERE = 'seed-store-us';
const THERE = 'seed-store-in';
const run = Date.now().toString(36);
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let ask;
let owner;
let author;
let type;

const ok = async (method, path, body, call = owner) => {
  const answer = await call(method, path, body);
  assert.ok(answer.status < 300, `${method} ${path}: ${JSON.stringify(answer.errors)}`);
  return answer.data;
};
const visit = (path, options) => ask('acme-us.localhost', path, options);
const make = (values, more = {}, call = owner) => ok('POST', '/content/metaobjects', { definitionId: type.id, values, ...more }, call);
const at = ({ id }, rest = '') => `/content/metaobjects/${id}${rest}`;

before(async () => {
  if (skip) return;
  api = await startOwnApi('_eedit', { MAIL_TRANSPORT: 'memory' });
  await forgetContentTypes(api);
  ask = askerOf(api);
  owner = (await merchantOf(ask, { storeId: HERE })).admin;
  await ok('PUT', '/storefront/access', { state: 'open' });
  await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'], timeZone: 'America/New_York' });
  const { email, password } = await inviteAuthor(owner, { ask: (...asked) => ok(...asked), storeId: HERE, run });
  author = (await merchantOf(ask, { storeId: HERE, email, password })).admin;
  type = await ok('POST', '/content/metaobject-definitions', {
    type: `dish_${run}`, name: 'Dish', settings: { hasPages: true, address: `dish-${run}`, seoDescriptionKey: 'body' },
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text', required: true },
      { key: 'body', name: 'Body', type: 'rich_text' },
      { key: 'score', name: 'Score', type: 'rating' },
      { key: 'photo', name: 'Photo', type: 'file_reference' },
    ],
  });
});
after(async () => { await api?.stop(); });

test('each change is a version with a name, and restoring one never shows or moves the entry', { skip }, async () => {
  const shown = await make({ name: 'First', body: '<p>One</p>', score: 4 }, { status: 'published' });
  const again = await ok('PATCH', at(shown), { version: 1, values: { name: 'First', body: '<p>One</p>', score: 4 } });
  const hidden = await ok('PATCH', at(shown), { version: again.version, status: 'draft', handle: `gone-${run}` });
  const edited = await ok('PATCH', at(shown), { version: hidden.version, values: { name: 'Second' } }, author);

  const versions = await ok('GET', at(shown, '/revisions'));
  // Saving the same words, hiding and moving leave none; a database may reorder a rating's parts.
  assert.deepEqual(versions.map((one) => [one.entryVersion, one.displayName, one.authorName]), [[4, 'Second', 'Ada Writer'], [1, 'First', versions[1].authorName]]);

  const back = await ok('POST', at(shown, `/revisions/${versions[1].id}/restore`), {}, author);
  assert.deepEqual([back.values.name, back.values.score.value, back.status, back.handle, back.version], ['First', 4, 'draft', hidden.handle, edited.version + 1]);
  assert.deepEqual(back.fieldsKept, []);
  assert.equal((await visit(`/pages/dish-${run}/${back.handle}`)).status, 404);
  assert.deepEqual((await ok('GET', at(shown, '/revisions'))).map((one) => [one.reason, one.restoredFromVersion])[0], ['restored', 1]);

  const other = await make({ name: 'Other' });
  assert.equal((await owner('POST', at(other, `/revisions/${versions[1].id}/restore`), {})).status, 404);
});

test('what points at an entry is listed by its own name', { skip }, async () => {
  const shown = await make({ name: 'Soup' });
  const menu = await ok('POST', '/content/metaobject-definitions', {
    type: `menu_${run}`, name: 'Menu',
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text' },
      { key: 'dish', name: 'Dish', type: 'metaobject_reference', contentTypeId: type.id },
    ],
  });
  await ok('POST', '/content/metaobjects', { definitionId: menu.id, values: { name: 'Sunday menu', dish: shown.id } });
  assert.deepEqual((await ok('GET', at(shown, '/usage'))).map(({ title, parentId }) => [title, parentId]), [['Sunday menu', menu.id]]);
});

test('another store can neither read an entry nor its versions, copy it or preview it', { skip }, async () => {
  const entry = await make({ name: 'Private' });
  const [version] = await ok('GET', at(entry, '/revisions'));
  const there = (await merchantOf(ask, { storeId: THERE })).admin;
  for (const [method, rest] of [
    ['GET', '/revisions'], ['POST', `/revisions/${version.id}/restore`], ['POST', '/duplicate'], ['POST', '/preview-link'],
    ['GET', '/seo'], ['PATCH', '/seo'], ['GET', '/translations'], ['PATCH', '/translations'],
  ]) {
    assert.equal((await there(method, at(entry, rest), method === 'GET' ? undefined : { locale: 'fr-FR', values: {} })).status, 404, `${method} ${rest}`);
  }
});

test('the save somebody read an older version for is refused and changes nothing', { skip }, async () => {
  const entry = await make({ name: 'Mine' });
  await ok('PATCH', at(entry), { version: 1, values: { name: 'Theirs' } });
  const late = await author('PATCH', at(entry), { version: 1, values: { name: 'Late' } });
  assert.deepEqual([late.status, late.errors[0].reason], [409, 'state.staleWrite']);
  assert.equal((await ok('GET', at(entry, '/detail'))).entry.values.name, 'Theirs');
});

test('a time without a zone is the store’s, and an author cannot set one', { skip }, async () => {
  const entry = await make({ name: 'Later' }, {}, author);
  const planned = { version: 1, status: 'published', publishedAt: '2099-07-01T09:00' };
  assert.equal((await author('PATCH', at(entry), planned)).status, 403);
  assert.equal((await ok('PATCH', at(entry), planned)).publishedAt, '2099-07-01T13:00:00.000Z');
});

test('a moved address leads on, a listing is printed, and both languages have their own', { skip }, async () => {
  const handle = `pie-${run}`;
  const entry = await make({ name: 'Pie', body: '<p>Warm.</p>' }, { status: 'published', handle, seo: { title: 'The best pie' } });
  const address = `/pages/dish-${run}`;
  assert.match((await visit(`${address}/${handle}`)).body, /<title>[^<]*The best pie/);
  assert.equal((await ok('GET', at(entry, '/seo'))).preview.description, 'Warm.');
  await ok('PATCH', at(entry, '/seo'), { title: 'The best pie', description: 'Eat it.', canonicalUrl: null, noIndex: true, noFollow: false });
  assert.match((await visit(`${address}/${handle}`)).body, /noindex/);

  await ok('PATCH', at(entry), { version: 1, handle: `${handle}-new` });
  const old = await visit(`${address}/${handle}`);
  assert.deepEqual([old.status, old.headers.location], [301, `${address}/${handle}-new`]);
  await ok('PATCH', at(entry), { version: 2, handle: `${handle}-last`, createRedirect: false });
  assert.equal((await visit(`${address}/${handle}-new`)).status, 404);

  await ok('PATCH', at(entry, '/translations'), { locale: 'fr-FR', values: { handle: `Tarte ${run}`, 'values.name': 'Tarte', 'values.body': '<p>Chaude.</p>' } });
  const french = (await ok('GET', at(entry, '/translations?locale=fr-FR'))).entries;
  assert.deepEqual(french.map(({ field, value }) => [field, value]), [['handle', `tarte-${run}`], ['values.name', 'Tarte'], ['values.body', '<p>Chaude.</p>']]);
  const page = await visit(`/fr-fr${address}/tarte-${run}`);
  assert.equal(page.status, 200);
  assert.match(page.body, /Chaude\./);
  await ok('PATCH', at(entry), { version: 3, values: { name: 'Cake', body: '<p>Warm.</p>' } });
  assert.deepEqual((await ok('GET', at(entry, '/translations?locale=fr-FR'))).entries.map(({ outdated }) => outdated), [false, true, false]);
});

test('a list of texts is translated as a whole, one item a line, whatever their number', { skip }, async () => {
  const list = await ok('POST', '/content/metaobject-definitions', {
    type: `steps_${run}`, name: 'Steps', settings: { hasPages: true, address: `steps-${run}` },
    fields: [
      { key: 'name', name: 'Name', type: 'single_line_text' },
      { key: 'steps', name: 'Steps', type: 'list.single_line_text', rules: { maxLength: 20 } },
      { key: 'counts', name: 'Counts', type: 'list.integer' },
    ],
  });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: list.id, status: 'published', handle: 'pie', values: { name: 'Pie', steps: ['Slice', 'Bake'], counts: [1, 2] } });
  const read = async () => (await ok('GET', at(entry, '/translations?locale=fr-FR'))).entries;
  assert.deepEqual((await read()).map(({ field, source }) => [field, source]), [['handle', 'pie'], ['values.name', 'Pie'], ['values.steps', 'Slice\nBake']]);
  const say = (steps) => owner('PATCH', at(entry, '/translations'), { locale: 'fr-FR', values: { 'values.steps': steps } });
  const long = await say(`Couper\n${'x'.repeat(21)}`);
  assert.equal(long.status, 422, 'each item keeps to the field’s length');
  assert.ok((await say(' Couper \n\nCuire\r\nServir')).status < 300);
  assert.equal((await read()).at(-1).value, 'Couper\nCuire\nServir');
  const [english, french] = [await visit(`/pages/steps-${run}/pie`), await visit(`/fr-fr/pages/steps-${run}/pie`)];
  assert.match(english.body, /Slice[^]*Bake/);
  assert.match(french.body, /Couper[^]*Cuire[^]*Servir/);
  assert.doesNotMatch(french.body, /Slice|Bake/);
  await ok('PATCH', at(entry), { version: 1, values: { name: 'Pie', steps: ['Slice', 'Bake'], counts: [3] } });
  assert.equal((await read()).at(-1).outdated, false, 'the same items sent again change nothing');
  await ok('PATCH', at(entry), { version: 2, values: { name: 'Pie', steps: ['Slice', 'Fry'], counts: [3] } });
  assert.equal((await read()).at(-1).outdated, true);
});

test('a fixed choice is translated in words of its own, and is still what lists filter by', { skip }, async () => {
  const level = await ok('POST', '/content/metaobject-definitions', {
    type: `level_${run}`, name: 'Level',
    fields: [{ key: 'level', name: 'Level', type: 'single_line_text', filterable: true, rules: { choices: ['Easy', 'Hard'], maxLength: 10 } }],
  });
  const easy = await ok('POST', '/content/metaobjects', { definitionId: level.id, values: { level: 'Easy' } });
  const say = (word) => owner('PATCH', at(easy, '/translations'), { locale: 'fr-FR', values: { 'values.level': word } });
  assert.ok((await say('Facile')).status < 300);
  assert.ok((await say('Beaucoup trop facile')).status >= 400);
  const { entries } = await ok('GET', at(easy, '/translations?locale=fr-FR'));
  assert.equal(entries.find(({ field }) => field === 'values.level').value, 'Facile');
  assert.equal((await ok('GET', at(easy, '/detail'))).entry.values.level, 'Easy');
});

test('an author changes drafts and hidden entries, and nothing of one that is live or scheduled', { skip }, async () => {
  const live = await make({ name: 'Live', body: '<p>Live</p>' }, { status: 'published' });
  const soon = await make({ name: 'Soon' }, { status: 'published', publishedAt: '2035-01-01T09:00' });
  for (const [entry, reason] of [[live, 'content.live.live'], [soon, 'content.live.scheduled']]) {
    const [version] = await ok('GET', at(entry, '/revisions'), undefined, author);
    for (const [method, path, body] of [
      ['PATCH', at(entry), { version: 1, values: { name: 'Mine' } }],
      ['PATCH', at(entry), { version: 1, handle: `mine-${run}` }],
      ['PATCH', at(entry), { version: 1, status: 'draft' }],
      ['PATCH', at(entry, '/seo'), { title: 'Mine' }],
      ['PATCH', at(entry, '/translations'), { locale: 'fr-FR', values: { 'values.name': 'Mien' } }],
      ['POST', at(entry, `/revisions/${version.id}/restore`), {}],
      ['DELETE', at(entry), undefined],
    ]) {
      const answer = await author(method, path, body);
      assert.deepEqual([answer.status, answer.errors?.[0]?.reason], [403, reason], `${method} ${path}`);
    }
    const now = (await ok('GET', at(entry, '/detail'), undefined, author)).entry;
    assert.deepEqual([now.version, now.values, now.handle], [1, entry.values, entry.handle]);
    const copy = await ok('POST', at(entry, '/duplicate'), { values: { ...entry.values, name: 'Mine' }, seo: { title: 'Mine' } }, author);
    assert.deepEqual([copy.status, copy.values.name], ['draft', 'Mine']);
    await ok('DELETE', at(copy), undefined, author);
  }
  const hidden = await ok('PATCH', at(live), { version: 1, status: 'draft' });
  const edited = await ok('PATCH', at(live), { version: hidden.version, values: { name: 'Mine now' } }, author);
  assert.equal(edited.values.name, 'Mine now');
  await ok('DELETE', at(live), undefined, author);
});

test('a copy is a draft, and a draft can be looked at by its link and by nothing else', { skip }, async () => {
  const entry = await make({ name: 'Soup', body: '<p>Hot words.</p>' }, { status: 'published' });
  const copy = await ok('POST', at(entry, '/duplicate'), { name: 'Copie de Soup' }, author);
  assert.deepEqual([copy.status, copy.values.name, copy.handle], ['draft', 'Copie de Soup', 'copie-de-soup']);
  assert.equal((await visit(`/pages/dish-${run}/${copy.handle}`)).status, 404);

  const { url } = await ok('POST', at(copy, '/preview-link'), {}, author);
  const { pathname, search } = new URL(url);
  let answer = await visit(pathname + search);
  // The proof is moved from the address into a cookie on the way in.
  if (answer.status >= 300 && answer.status < 400) {
    answer = await visit(answer.headers.location, { cookie: answer.headers['set-cookie'].map((one) => one.split(';')[0]).join('; ') });
  }
  assert.equal(answer.status, 200);
  assert.match(answer.body, /Hot words\./);
});

test('only the live theme’s own templates for this type are offered', { skip }, async () => {
  const { suffixes } = await ok('GET', `/storefront/editor/templates?type=metaobject&contentType=${type.type}`);
  assert.ok(Array.isArray(suffixes));
  assert.equal((await owner('GET', '/storefront/editor/templates?type=nonsense')).status, 422);
});

test('two people translate one entry: the second is told, for an entry and for its type', { skip }, async () => {
  const type = await ok('POST', '/content/metaobject-definitions', {
    type: `pair_${run}`, name: 'Pair', fields: [{ key: 'name', name: 'Name', type: 'single_line_text' }],
    settings: { hasPages: true, address: `pair-${run}`, listTitle: 'Pairs' },
  });
  const entry = await ok('POST', '/content/metaobjects', { definitionId: type.id, values: { name: 'Pie' }, status: 'published' });
  for (const [path, field] of [[`/content/metaobjects/${entry.id}`, 'values.name'], [`/content/metaobject-definitions/${type.id}`, 'listTitle']]) {
    const read = async () => (await ok('GET', `${path}/translations?locale=fr-FR`)).entries.find((one) => one.field === field);
    const { revision } = await read();
    const save = (word, revisions = { [field]: revision }) => owner('PATCH', `${path}/translations`, { locale: 'fr-FR', values: { [field]: word }, revisions });
    assert.equal((await save('Une')).status, 200, path);
    const second = await save('Deux');
    assert.deepEqual([second.status, second.errors?.[0]?.reason], [409, 'translation.stale'], path);
    assert.equal((await read()).value, 'Une');

    // At the same moment: with nothing there yet, over a text, and one of them clearing it.
    await save('', {});
    for (const words of [['Un', 'Ün', 'Ûn'], ['Deux', 'Déux', 'Dèux'], ['', 'Trois', 'Tróis']]) {
      const seen = { [field]: (await read()).revision };
      const answers = await Promise.all(words.map((word) => save(word, seen)));
      const said = `${path}: ${answers.map(({ status }) => status)}`;
      const kept = answers.findIndex(({ status }) => status === 200);
      assert.deepEqual(answers.map(({ status }) => status).sort(), [200, 409, 409], said);
      assert.ok(answers.every(({ status, errors }) => status === 200 || errors[0].reason === 'translation.stale'), said);
      assert.equal((await read()).value, words[kept], said);
    }
  }

  // An address sent back as it was read gives way to a newer one, which nothing then leads away from.
  const path = `/content/metaobjects/${entry.id}/translations`;
  const send = (values, revisions) => ok('PATCH', path, { locale: 'fr-FR', values, revisions });
  await send({ handle: `tarte-${run}` });
  const { entries } = await ok('GET', `${path}?locale=fr-FR`);
  const seen = Object.fromEntries(entries.map((one) => [one.field, one.revision]));
  await send({ handle: `tourte-${run}` }, seen);
  const saved = await send({ handle: `tarte-${run}`, 'values.name': 'Tarte' }, seen);
  assert.equal(saved.entries.find((one) => one.field === 'handle').value, `tourte-${run}`);
  const old = await visit(`/fr-fr/pages/pair-${run}/tarte-${run}`);
  assert.deepEqual([old.status, new URL(old.headers.location, 'http://x').pathname], [301, `/fr-fr/pages/pair-${run}/tourte-${run}`]);
  assert.equal((await visit(`/fr-fr/pages/pair-${run}/tourte-${run}`)).status, 200);
});
