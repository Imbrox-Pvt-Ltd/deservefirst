/**
 * Content · tests/entry-history.test.mjs
 * An entry's saved versions, its copy, its address, its listing and its other
 * languages: what a restore may bring back, and what it must leave alone.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { test } from 'node:test';

import { EMPTY_SEO } from '../../../../dist/core/entity-toolkit/index.js';
import { EntryPageService, MetaobjectService, NO_EXTRAS } from '../../../../dist/modules/content/application/index.js';

/** The very module the service calls, so its allowances can be counted. */
const patterns = createRequire(import.meta.url)('../../../../dist/core/entity-toolkit/bounded-pattern.js');

const NOW = new Date('2027-03-01T12:00:00Z');
const LATER = new Date('2027-03-02T12:00:00Z');
const AUTHOR = { userId: 'author', canPublish: false, canSeeFiles: false };
const EDITOR = { userId: 'editor', canPublish: true, canSeeFiles: true };
const NAMES = { author: 'Ann', editor: 'Ed' };

const field = (key, type = 'single_line_text', more = {}) => ({ key, name: key.toUpperCase(), type, required: false, description: null, ...more });

function translationPort() {
  const rows = new Map();
  const at = (...parts) => parts.join('|');
  return {
    rows,
    forOwner: async (owner, locale) =>
      Object.fromEntries([...rows.entries()].filter(([key]) => key.startsWith(at(owner, locale, ''))).map(([key, row]) => [key.split('|')[2], row])),
    save: async (owner, locale, name, value) => void rows.set(at(owner, locale, name), { value, outdated: false }),
    clear: async (owner, locale, name) => void rows.delete(at(owner, locale, name)),
    markOutdated: async (owner, names) => {
      for (const [key, row] of rows) {
        const [id, , name] = key.split('|');
        if (id === owner && names.includes(name)) rows.set(key, { ...row, outdated: true });
      }
    },
  };
}

async function shop({ fields = [field('title'), field('body', 'rich_text')], settings = {}, history = {} } = {}) {
  const types = new Map();
  const rows = new Map();
  const versions = [];
  const events = [];
  const listings = new Map();
  const files = new Map([['pic', { mimeType: 'image/png' }], ['new', { mimeType: 'image/png' }]]);
  const translations = translationPort();
  const seo = { get: async (id) => listings.get(id) ?? EMPTY_SEO, put: async (id, listing) => void listings.set(id, listing) };
  let made = 0;
  const stored = (map) => ({
    findById: async (id) => map.get(id) ?? null,
    insert: async (one) => (map.set(one.id, one), one),
    update: async (one) => (map.set(one.id, one), one),
    softDelete: async (id) => void map.delete(id),
  });
  const service = new MetaobjectService(
    {
      ...stored(types),
      findByType: async () => null,
      findByAddress: async () => null,
      count: async () => types.size,
    },
    {
      ...stored(rows),
      withIds: async (ids) => ids.flatMap((id) => rows.get(id) ?? []),
      takenHandlesFor: async (type) => new Set([...rows.values()].filter((one) => one.definitionId === type).map(({ handle }) => handle)),
      countFor: async () => rows.size,
    },
    {
      newId: () => `id${++made}`,
      slugify: (word) => word.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''),
      disambiguate: (base, taken) => (taken.has(base) ? `${base}-2` : base),
      emit: async (name, payload) => void events.push({ name, ...payload }),
    },
    async (id) => files.has(id),
    {
      ...NO_EXTRAS,
      now: () => NOW,
      nameOf: async (id) => NAMES[id] ?? null,
      languages: { outdated: (_owner, id, names) => translations.markOutdated(id, names) },
      seo,
      history: {
        record: async (one) => void versions.unshift({ ...one, id: `v${versions.length + 1}`, createdAt: NOW.toISOString() }),
        list: async (id) => versions.filter(({ entryId }) => entryId === id),
        find: async (entry, id) => versions.find((one) => one.entryId === entry && one.id === id) ?? null,
        ...history,
      },
    },
    { file: async (id) => files.get(id) ?? null },
  );
  const type = await service.createDefinition({
    type: 'recipe', name: 'Recipe', fields, settings: { address: 'recipes', hasPages: true, ...settings },
  });
  const write = (values, more = {}, who = EDITOR) => service.createEntry({ definitionId: type.id, values, ...more }, who);
  return { service, type, write, rows, versions, events, listings, files, translations, seo };
}

test('each change of words is a version under the name of whoever made it, and nothing else is', async () => {
  const { service, write, versions } = await shop();
  const { id } = await write({ title: 'Pie' });
  await service.updateEntry(id, 1, { values: { title: 'Pies' } }, AUTHOR);
  await service.updateEntry(id, 2, { values: { title: 'Pies' }, status: 'published', handle: 'moved' }, EDITOR);
  assert.deepEqual(versions.map((one) => [one.entryVersion, one.authorName, one.values.title, one.reason]), [
    [2, 'Ann', 'Pies', 'saved'],
    [1, 'Ed', 'Pie', 'saved'],
  ]);
});

test('a version that cannot be kept does not cost somebody their save', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { write } = await shop({ history: { record: async () => { throw new Error('disk full'); } } });
  assert.equal((await write({ title: 'Pie' })).values.title, 'Pie');
});

test('restoring brings the words back and never the visibility, the date, the address or the template', async () => {
  const { service, write, versions } = await shop();
  const { id } = await write({ title: 'Shown', body: '<p>Shown</p>' }, { status: 'published' });
  await service.updateEntry(id, 1, { values: { title: 'Hidden' }, status: 'draft', handle: 'hidden', templateSuffix: 'wide' }, EDITOR);

  const { entry, fieldsKept } = await service.restoreRevision(id, versions.at(-1).id, AUTHOR);
  assert.deepEqual(entry.values, { title: 'Shown', body: '<p>Shown</p>' });
  assert.deepEqual([entry.status, entry.publishedAt, entry.handle, entry.templateSuffix, entry.version], ['draft', NOW, 'hidden', 'wide', 3]);
  assert.equal(entry.displayName, 'Shown');
  assert.deepEqual(fieldsKept, []);
  assert.deepEqual([versions[0].reason, versions[0].restoredFromVersion, versions[0].authorName], ['restored', 1, 'Ann']);
});

test('restoring does not hide or move the date of an entry that is planned', async () => {
  const { service, write, versions } = await shop();
  const { id } = await write({ title: 'One' });
  await service.updateEntry(id, 1, { values: { title: 'Two' }, status: 'published', publishedAt: LATER }, EDITOR);
  const { entry } = await service.restoreRevision(id, versions.at(-1).id, EDITOR);
  assert.deepEqual([entry.values.title, entry.status, entry.publishedAt], ['One', 'published', LATER]);
});

test('a version of another entry is not found here', async () => {
  const { service, write, versions } = await shop();
  await write({ title: 'Theirs' });
  const mine = await write({ title: 'Mine' });
  await assert.rejects(service.restoreRevision(mine.id, versions.at(-1).id, EDITOR), { status: 404 });
});

test('a file somebody may not see is neither brought back nor taken away, and its field is named', async () => {
  const { service, write, versions } = await shop({ fields: [field('title'), field('photo', 'file_reference')] });
  const { id } = await write({ title: 'One', photo: 'pic' });
  await service.updateEntry(id, 1, { values: { title: 'Two', photo: 'new' } }, EDITOR);
  await service.updateEntry(id, 2, { values: { title: 'Three' } }, EDITOR);
  await service.updateEntry(id, 3, { values: { title: 'Four', photo: 'new' } }, EDITOR);

  const back = await service.restoreRevision(id, versions.at(-1).id, AUTHOR);
  assert.deepEqual([back.entry.values, back.fieldsKept], [{ title: 'One', photo: 'new' }, ['PHOTO']]);
  const without = await service.restoreRevision(id, versions.find((one) => one.entryVersion === 3).id, AUTHOR);
  assert.deepEqual([without.entry.values, without.fieldsKept], [{ title: 'Three', photo: 'new' }, ['PHOTO']]);
  const seen = await service.restoreRevision(id, versions.at(-1).id, EDITOR);
  assert.deepEqual([seen.entry.values, seen.fieldsKept], [{ title: 'One', photo: 'pic' }, []]);
});

test('what no longer exists, no longer fits or may no longer be empty leaves its field as it is', async () => {
  const { service, type, write, versions, files } = await shop({ fields: [field('title'), field('photo', 'file_reference'), field('size'), field('note')] });
  const { id } = await write({ title: 'One', photo: 'pic', size: 'enormous' });
  await service.updateEntry(id, 1, { values: { title: 'Two', photo: 'new', size: 'big', note: 'N' } }, EDITOR);
  files.delete('pic');
  await service.updateDefinition(type.id, 1, {
    fields: [field('title'), field('photo', 'file_reference'), field('size', 'single_line_text', { rules: { maxLength: 3 } }), field('note', 'single_line_text', { required: true })],
  }, EDITOR);
  const { entry, fieldsKept } = await service.restoreRevision(id, versions.at(-1).id, EDITOR);
  assert.deepEqual(entry.values, { title: 'One', photo: 'new', size: 'big', note: 'N' });
  assert.deepEqual(fieldsKept, ['PHOTO', 'SIZE', 'NOTE']);
});

test('markup a version holds is cleaned again, and fields the type hid or gained are left alone', async () => {
  const { service, type, write, versions, rows } = await shop({ fields: [field('title'), field('body', 'rich_text'), field('old')] });
  const { id } = await write({ title: 'One', body: '<p>One</p>', old: 'then' });
  await service.updateEntry(id, 1, { values: { title: 'Two', old: 'now' } }, EDITOR);
  versions.at(-1).values.body = '<p onclick="x()">One</p><script>x()</script>';
  await service.updateDefinition(type.id, 1, { fields: [field('title'), field('body', 'rich_text'), field('fresh')] }, EDITOR);
  await service.updateEntry(id, 2, { values: { title: 'Two', fresh: 'F' } }, EDITOR);

  assert.ok(!('old' in (await service.revisionsFor(id)).at(-1).values));
  await service.restoreRevision(id, versions.at(-1).id, EDITOR);
  assert.deepEqual(rows.get(id).values, { title: 'One', body: '<p>One</p>', old: 'now', fresh: 'F' });
});

test('an address moves to one nobody has, and says whether a redirect was wanted', async () => {
  const { service, write, events } = await shop();
  await write({ title: 'Taken' });
  const { id } = await write({ title: 'Pie' }, { status: 'published' });
  assert.equal((await service.updateEntry(id, 1, { handle: 'Taken' }, EDITOR)).handle, 'taken-2');
  await service.updateEntry(id, 2, { handle: 'third', createRedirect: false }, EDITOR);
  assert.deepEqual(
    events.filter(({ name }) => name === 'content.entry.updated').map((one) => [one.previousHandle, one.handle, one.wasVisible, one.createRedirect]),
    [['pie', 'taken-2', true, true], ['taken-2', 'third', true, false]],
  );
});

test('a title no address can be made of still gives one', async () => {
  const { write } = await shop();
  assert.equal((await write({ title: '寿司' })).handle, 'recipe');
});

test('a copy is a draft with the words and the listing, and no search engine is sent back to the first', async () => {
  const { service, write, listings, versions } = await shop({ fields: [field('title'), field('code', 'single_line_text', { uniqueValues: true })] });
  const { id } = await write({ title: 'Pie', code: 'A1' }, { status: 'published', seo: { title: 'Best pie' } });
  listings.set(id, { ...listings.get(id), canonicalUrl: 'https://a.example/pie' });
  const copy = await service.duplicateEntry(id, AUTHOR, 'Pie (copie)');
  assert.deepEqual([copy.status, copy.publishedAt, copy.values, copy.handle, copy.version], ['draft', null, { title: 'Pie (copie)' }, 'pie-copie', 1]);
  assert.deepEqual([listings.get(copy.id).title, listings.get(copy.id).canonicalUrl], ['Best pie', null]);
  assert.equal(versions.filter(({ entryId }) => entryId === copy.id).length, 1);
});

test('somebody who may not see files can copy an entry that shows one', async () => {
  const { service, write } = await shop({ fields: [field('title'), field('photo', 'file_reference')] });
  const { id } = await write({ title: 'Pie', photo: 'pic' });
  assert.equal((await service.duplicateEntry(id, AUTHOR)).values.photo, 'pic');
});

test('a listing that is refused leaves the entry unsaved', async () => {
  const { service, write, rows } = await shop();
  const { id } = await write({ title: 'Pie' });
  await assert.rejects(service.updateEntry(id, 1, { values: { title: 'Cake' }, seo: { title: 'x'.repeat(5000) } }, EDITOR));
  assert.equal(rows.get(id).values.title, 'Pie');
});

function languagesOf({ service, seo, translations }) {
  const redirects = [];
  const parts = { seo, translations };
  const pages = new EntryPageService(
    service, { entries: parts, types: parts }, async () => ['en', 'fr'], async (...pair) => void redirects.push(pair),
    async () => {}, (word) => word.toLowerCase().replaceAll(' ', '-'),
  );
  const languages = {
    read: (...asked) => pages.entryTranslations(...asked),
    write: (id, locale, values, actor = EDITOR, revisions = undefined) => pages.saveEntryTranslations(id, locale, values, actor, revisions),
  };
  return { languages, redirects, pages };
}

test('words are translated by the rules of their field, and marked when the original moves', async () => {
  const { service, write, translations, seo, type } = await shop({ fields: [field('title', 'single_line_text', { rules: { maxLength: 5 } }), field('body', 'rich_text'), field('count', 'integer')] });
  const { languages, redirects } = languagesOf({ service, seo, translations });
  const { id } = await write({ title: 'Pie', body: '<p>Pie</p>', count: 2 });

  assert.deepEqual((await languages.read(id)).entries.map(({ field: name, source }) => [name, source]), [
    ['handle', 'pie'], ['values.title', 'Pie'], ['values.body', '<p>Pie</p>'],
  ]);
  await languages.write(id, 'fr', { handle: 'La Tarte', 'values.title': 'Tarte', 'values.body': '<p>Tarte</p><script>x()</script>' });
  const said = Object.fromEntries((await languages.read(id, 'fr')).entries.map((one) => [one.field, one.value]));
  assert.deepEqual(said, { handle: 'la-tarte', 'values.title': 'Tarte', 'values.body': '<p>Tarte</p>' });
  await assert.rejects(languages.write(id, 'fr', { 'values.title': 'Trop long' }), { field: 'values.title' });
  await assert.rejects(languages.write(id, 'fr', { 'values.count': '3' }), { reason: 'translation.field.notTranslatable' });

  assert.equal(redirects.length, 0);
  await languages.write(id, 'fr', { handle: 'tarte' });
  assert.deepEqual(redirects, [['/fr/pages/recipes/la-tarte', '/fr/pages/recipes/tarte']]);

  // Sent back as it was read, it gives way to what somebody else saved meanwhile, and nothing leads back.
  const { revision } = (await languages.read(id, 'fr')).entries[0];
  await languages.write(id, 'fr', { handle: 'tourte' });
  const kept = await languages.write(id, 'fr', { handle: 'tarte', 'values.title': 'Pain' }, EDITOR, { handle: revision });
  assert.deepEqual(kept.entries.slice(0, 2).map(({ value }) => value), ['tourte', 'Pain']);
  assert.deepEqual(redirects.slice(1), [['/fr/pages/recipes/tarte', '/fr/pages/recipes/tourte']]);
  // A redirect is public, so a draft of somebody who may not publish makes none.
  await languages.write(id, 'fr', { handle: 'quiche' }, AUTHOR);
  assert.equal(redirects.length, 2);

  await service.updateEntry(id, 1, { values: { title: 'Cake', body: '<p>Pie</p>', count: 2 } }, EDITOR);
  assert.deepEqual((await languages.read(id, 'fr')).entries.map((one) => one.outdated), [false, true, false]);

  await service.updateDefinition(type.id, 1, { settings: { translatable: false } }, EDITOR);
  assert.deepEqual((await languages.read(id, 'fr')).entries, []);
});

test('choices, a pattern and a least length hold the original only; the most, cleaning and safe links hold a translation too', async () => {
  const { service, write, rows, translations, seo } = await shop({ fields: [
    field('title', 'single_line_text', { rules: { choices: ['Easy', 'Hard'] } }),
    field('code', 'single_line_text', { uniqueValues: true, rules: { pattern: '^[A-Z]+$', minLength: 3, maxLength: 8 } }),
    field('body', 'rich_text'),
  ] });
  const { languages } = languagesOf({ service, seo, translations });
  const { id } = await write({ title: 'Easy', code: 'PIE', body: '<p>Pie</p>' });

  await languages.write(id, 'fr', {
    'values.title': 'Facile', 'values.code': 'tarte', 'values.body': '<p><a href="javascript:x()">Tarte</a></p><script>x()</script>',
  });
  const said = Object.fromEntries((await languages.read(id, 'fr')).entries.map((one) => [one.field, one.value]));
  assert.equal(said['values.title'], 'Facile');
  assert.equal(said['values.code'], 'tarte');
  assert.doesNotMatch(said['values.body'], /javascript|script/);
  assert.match(said['values.body'], /Tarte/);
  await assert.rejects(languages.write(id, 'fr', { 'values.code': 'trop long' }), { field: 'values.code', reason: 'fieldRule.value.maxLength' });

  await languages.write(id, 'fr', { 'values.code': '餅' });
  assert.equal((await languages.read(id, 'fr')).entries.find((one) => one.field === 'values.code').value, '餅');

  // What lists filter by is still what was chosen, and the original keeps its rules.
  assert.equal(rows.get(id).values.title, 'Easy');
  await assert.rejects(service.updateEntry(id, 1, { values: { title: 'Facile', code: 'PIE' } }, EDITOR), { reason: 'fieldRule.value.choices' });
});

test('a save of translations has one allowance of time, not one for each field', async (t) => {
  const { service, write, translations, seo } = await shop({ fields: ['title', 'one', 'two'].map((key) => field(key, 'single_line_text')) });
  const { languages } = languagesOf({ service, seo, translations });
  const { id } = await write({ title: 'Pie', one: 'One', two: 'Two' });

  const allowance = t.mock.method(patterns, 'patternTime');
  await languages.write(id, 'fr', { 'values.title': 'Tarte', 'values.one': 'Un', 'values.two': 'Deux' });
  assert.equal(allowance.mock.callCount(), 1);
});

for (const [state, more] of [
  ['live', { status: 'published' }],
  ['scheduled', { status: 'published', publishedAt: LATER }],
]) {
  test(`somebody who may not publish changes nothing of a ${state} entry, and may copy it`, async () => {
    const made = await shop({ history: {} });
    const { service, write, rows, versions, listings, translations } = made;
    const { languages, pages } = languagesOf(made);
    const { id } = await write({ title: 'Pie' }, more);
    const [first] = versions;
    const before = structuredClone(rows.get(id));

    const refused = { status: 403, reason: `content.live.${state}` };
    await assert.rejects(service.updateEntry(id, 1, { values: { title: 'Cake' } }, AUTHOR), refused);
    await assert.rejects(service.updateEntry(id, 1, { handle: 'cake' }, AUTHOR), refused);
    // Told about the rule and not about the version, whoever saved in between.
    await assert.rejects(service.updateEntry(id, 9, { status: 'draft' }, AUTHOR), refused);
    await assert.rejects(service.restoreRevision(id, first.id, AUTHOR), refused);
    await assert.rejects(service.deleteEntry(id, AUTHOR), refused);
    await assert.rejects(pages.saveEntrySeo(id, { ...EMPTY_SEO, title: 'Mine' }, AUTHOR), refused);
    await assert.rejects(languages.write(id, 'fr', { 'values.title': 'Tarte' }, AUTHOR), refused);
    assert.deepEqual([rows.get(id), versions.length, listings.size, translations.rows.size], [before, 1, 0, 0]);

    const copy = await service.duplicateEntry(id, AUTHOR, 'Mine');
    assert.deepEqual([copy.status, copy.values.title], ['draft', 'Mine']);
    await service.updateEntry(copy.id, 1, { values: { title: 'Mine 2' } }, AUTHOR);
    await service.deleteEntry(copy.id, AUTHOR);
    await service.updateEntry(id, 1, { values: { title: 'Cake' } }, EDITOR);
  });
}

test('a hidden entry is an author’s to change again', async () => {
  const { service, write } = await shop();
  const { id } = await write({ title: 'Pie' }, { status: 'published' });
  await service.updateEntry(id, 1, { status: 'draft' }, EDITOR);
  assert.equal((await service.updateEntry(id, 2, { values: { title: 'Cake' } }, AUTHOR)).values.title, 'Cake');
});

test('what could not be saved over a live entry becomes a draft of its own, exactly as typed', async () => {
  const { service, write, listings } = await shop({ fields: [
    field('title'), field('photo', 'file_reference'), field('code', 'single_line_text', { uniqueValues: true }),
  ] });
  const { id } = await write({ title: 'Pie', photo: 'pic', code: 'A1' }, { status: 'published', seo: { title: 'Best pie', description: 'Warm' } });
  const copy = await service.duplicateEntry(id, AUTHOR, undefined, {
    // The photo was there already, so not being able to see files does not lose the text.
    values: { title: 'My pie', photo: 'pic', code: 'A1' }, seo: { title: 'My best pie' },
  });
  assert.deepEqual([copy.values, copy.status], [{ title: 'My pie', photo: 'pic' }, 'draft']);
  assert.deepEqual([listings.get(copy.id).title, listings.get(copy.id).description], ['My best pie', 'Warm']);
  assert.equal((await service.duplicateEntry(id, AUTHOR, undefined, { values: { title: 'Pie', code: 'B2' } })).values.code, 'B2');
});
