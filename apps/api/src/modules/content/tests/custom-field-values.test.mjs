/**
 * Content · tests/custom-field-values.test.mjs
 * What a store's own fields may hold, and what a restored version may bring back.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { fieldsMove, PageService, RecordFields } from '../../../../dist/modules/content/application/index.js';
import { checkedEntryValues, entryFieldsFrom } from '../../../../dist/modules/content/domain/index.js';

const definition = (key, type, more = {}) => ({
  id: `d-${key}`, owner: 'page', namespace: 'custom', key, name: `The ${key}`, description: null, type,
  contentTypeId: null, onStorefront: true, version: 1, ...more,
});

/** One store: its definitions, its values, and the entries and files it has. */
function store() {
  const definitions = [
    definition('line', 'single_line_text'),
    definition('text', 'multi_line_text'),
    definition('rich', 'rich_text'),
    definition('count', 'integer'),
    definition('price', 'decimal'),
    definition('yes', 'boolean'),
    definition('day', 'date'),
    definition('link', 'url'),
    definition('file', 'file_reference'),
    definition('author', 'metaobject_reference', { contentTypeId: 'authors' }),
    definition('authors', 'list.metaobject_reference', { contentTypeId: 'authors' }),
  ];
  const entries = new Map([
    ['ann', { id: 'ann', contentTypeId: 'authors', name: 'Ann', status: 'published' }],
    ['bob', { id: 'bob', contentTypeId: 'authors', name: 'Bob', status: 'draft' }],
    ['soup', { id: 'soup', contentTypeId: 'recipes', name: 'Soup', status: 'published' }],
  ]);
  const files = new Map([['photo', { id: 'photo', name: 'photo.jpg', url: '/photo.jpg', alt: '', mimeType: 'image/jpeg' }]]);
  const rows = new Map();
  const held = (owner) => rows.get(owner) ?? rows.set(owner, new Map()).get(owner);
  const values = {
    forOwner: async (owner) => new Map(held(owner)),
    put: async (owner, list) => { for (const { definitionId, value } of list) held(owner).set(definitionId, value); },
    clear: async (owner, ids) => { for (const id of ids) held(owner).delete(id); },
  };
  const fields = new RecordFields('page', { list: async () => definitions }, values, {
    entries: async (ids) => ids.map((id) => entries.get(id)).filter(Boolean),
    file: async (id) => files.get(id) ?? null,
  });
  const save = async (sent, reader) => {
    const prepared = await fields.prepare('p1', sent, reader);
    await fields.write('p1', prepared);
    return prepared;
  };
  return { fields, definitions, entries, files, held, save };
}

const refused = (reason, pointer) => (error) =>
  error.status === 422 && error.reason === reason && (!pointer || error.field === pointer);

test('each kind is stored as a theme prints it and read back as what it is', async () => {
  const { fields, held, save } = store();
  await save({
    'custom.line': 'One line', 'custom.text': 'Two\nlines', 'custom.count': 12, 'custom.price': '12.50',
    'custom.yes': false, 'custom.day': '2026-02-28', 'custom.link': 'https://example.com/a?b=1',
    'custom.file': 'photo', 'custom.author': 'ann', 'custom.authors': ['bob', 'ann', 'bob'],
  });
  assert.equal(held('p1').get('d-price'), '12.50');
  assert.equal(held('p1').get('d-yes'), 'false');
  const read = await fields.read('p1');
  assert.equal(read['custom.count'], 12);
  assert.equal(read['custom.yes'], false);
  assert.deepEqual(read['custom.authors'], ['bob', 'ann']);
});

test('a value of the wrong kind is refused at its own field, and nothing is stored', async () => {
  const { save, held } = store();
  const tries = [
    ['line', 'a\nb', 'content.error.oneLine'],
    ['line', { a: 1 }, 'content.error.text'],
    ['line', 'x'.repeat(65_537), 'customField.error.valueTooLong'],
    ['count', '1.5', 'content.error.wholeNumber'],
    ['price', 'ten', 'content.error.number'],
    ['yes', 'true', 'content.error.yesNo'],
    ['day', '2026-02-30', 'content.error.date'],
    ['link', 'javascript:alert(1)', 'customField.error.url'],
    ['link', 'java\nscript:alert(1)', 'customField.error.url'],
    ['link', 'data:text/html,x', 'customField.error.url'],
    ['link', '//evil.example/a', 'customField.error.url'],
    ['link', `https://example.com/${'a'.repeat(2_048)}`, 'customField.error.url'],
    ['authors', 'ann', 'customField.error.list'],
    ['authors', Array.from({ length: 129 }, (_, at) => `e${at}`), 'customField.error.listTooLong'],
    ['nothing', 'x', 'customField.error.unknown'],
  ];
  for (const [key, value, reason] of tries) {
    await assert.rejects(save({ 'custom.text': 'fine', [`custom.${key}`]: value }), refused(reason, `fields.custom.${key}`), key);
  }
  assert.equal(held('p1').size, 0);
});

test('rich text is cleaned on the way in', async () => {
  const { fields, save } = store();
  await save({ 'custom.rich': '<p onclick="x()">Hi<script>alert(1)</script> <a href="javascript:x">there</a></p>' });
  const { 'custom.rich': html } = await fields.read('p1');
  assert.doesNotMatch(html, /script|onclick|javascript/);
  assert.match(html, /Hi/);
});

test('a reference names this store’s own record, of the right type, that the person can see', async () => {
  const { save } = store();
  const unknown = refused('metaobject.reference.unknown');
  await assert.rejects(save({ 'custom.author': 'another-stores' }), unknown);
  await assert.rejects(save({ 'custom.author': 'soup' }), unknown);
  await assert.rejects(save({ 'custom.authors': ['ann', 'another-stores'] }), unknown);
  await assert.rejects(save({ 'custom.file': 'another-stores' }), unknown);
  await assert.rejects(save({ 'custom.file': 'photo' }, { canSeeFiles: false }), unknown);
});

test('a reference already held does not stop the rest being edited after its target is gone', async () => {
  const { save, entries } = store();
  await save({ 'custom.authors': ['ann', 'bob'] });
  entries.delete('ann');
  await save({ 'custom.authors': ['bob', 'ann'], 'custom.line': 'x' });
});

test('an empty value clears the field, and sending what is held changes nothing', async () => {
  const { save, held } = store();
  await save({ 'custom.line': 'x', 'custom.authors': ['ann'] });
  assert.equal(fieldsMove(await save({ 'custom.line': 'x' })), false);
  await save({ 'custom.line': '', 'custom.authors': [] });
  assert.equal(held('p1').size, 0);
});

test('names are given only for what this person may see', async () => {
  const { fields, save } = store();
  await save({ 'custom.file': 'photo', 'custom.author': 'ann' });
  const read = await fields.read('p1');
  assert.deepEqual((await fields.labels(read)).files.map(({ name }) => name), ['photo.jpg']);
  const seen = await fields.labels(read, { canSeeFiles: false });
  assert.deepEqual(seen.files, []);
  assert.deepEqual(seen.entries.map(({ name }) => name), ['Ann']);
});

test('a restore puts back what still can be, and names what it left alone', async () => {
  const { fields, definitions, entries, save } = store();
  await save({ 'custom.line': 'old', 'custom.count': 1, 'custom.author': 'ann', 'custom.authors': ['bob'] });
  const then = await fields.snapshot('p1');
  await save({ 'custom.line': 'new', 'custom.count': null, 'custom.author': 'bob', 'custom.authors': ['ann'], 'custom.text': 'added' });

  definitions.splice(definitions.findIndex(({ key }) => key === 'count'), 1);
  definitions.push(definition('later', 'single_line_text'));
  await save({ 'custom.later': 'kept' });
  entries.delete('ann');

  const prepared = await fields.prepareRestore('p1', then);
  await fields.write('p1', prepared);
  assert.deepEqual(prepared.kept, ['The author']);
  assert.deepEqual(await fields.read('p1'), {
    'custom.line': 'old', 'custom.author': 'bob', 'custom.authors': ['bob'], 'custom.later': 'kept',
  });
});

test('a restore by somebody who may not see files neither brings one back nor takes one off', async () => {
  const { fields, files, save } = store();
  const without = await fields.snapshot('p1');
  await save({ 'custom.file': 'photo' });
  const withPhoto = await fields.snapshot('p1');
  files.set('other', { ...files.get('photo'), id: 'other' });
  await save({ 'custom.file': 'other' });

  for (const version of [withPhoto, without]) {
    const prepared = await fields.prepareRestore('p1', version, { canSeeFiles: false });
    assert.equal(fieldsMove(prepared), false);
    assert.deepEqual(prepared.kept, ['The file']);
  }
  assert.equal(fieldsMove(await fields.prepareRestore('p1', withPhoto)), true);
});

test('a version from before fields were kept leaves them alone', async () => {
  const { fields, save } = store();
  await save({ 'custom.line': 'x' });
  assert.equal(fieldsMove(await fields.prepareRestore('p1', null)), false);
});

test('a page: a field alone makes a version, a stale save stores nothing, a restore brings it back', async () => {
  const { fields } = store();
  let page = null;
  const versions = [];
  const service = new PageService(
    {
      findById: async () => page,
      takenHandles: async () => new Set(),
      insert: async (next) => (page = next),
      update: async (next, expected) => {
        if (page.version !== expected) throw Object.assign(new Error('stale'), { name: 'StaleWriteError', status: 409 });
        return (page = next);
      },
    },
    { newId: () => 'p1', now: () => new Date(), slugify: (text) => text.toLowerCase(), disambiguate: (base) => base, recordTimeline: async () => {}, emit: async () => {} },
    undefined, undefined, undefined,
    {
      append: async (version) => { versions.push({ ...version, id: `v${versions.length + 1}` }); },
      list: async () => [...versions].reverse(),
      find: async (_page, id) => versions.find((version) => version.id === id) ?? null,
    },
    undefined, undefined, undefined, undefined, fields,
  );
  await service.create({ title: 'About', fields: { 'custom.line': 'first' } });
  await service.update('p1', 1, { fields: { 'custom.line': 'second' } });
  assert.equal(versions.length, 2);

  await assert.rejects(service.update('p1', 1, { fields: { 'custom.line': 'lost' } }), (error) => error.status === 409);
  assert.deepEqual(await service.fieldsOf('p1'), { 'custom.line': 'second' });

  const listed = await service.revisionsFor('p1');
  assert.deepEqual(listed.map((version) => version.fields), [{ 'custom.line': 'second' }, { 'custom.line': 'first' }]);
  assert.equal('customFields' in listed[0], false);

  const restored = await service.restoreRevision('p1', 'v1');
  assert.deepEqual(restored.fieldsKept, []);
  assert.deepEqual(await service.fieldsOf('p1'), { 'custom.line': 'first' });
});

test('an entry’s rich text is cleaned, and its address must be one a reader can follow', async () => {
  const type = {
    id: 't', type: 'person', name: 'Person', description: null, displayNameKey: null, version: 1,
    fields: [
      { key: 'bio', name: 'Bio', type: 'rich_text', required: false, description: null },
      { key: 'site', name: 'Site', type: 'url', required: false, description: null },
    ],
  };
  const clean = await checkedEntryValues(type, { bio: '<p>Hi<script>x()</script></p>', site: 'https://a.test' });
  assert.equal(clean.bio.includes('script'), false);
  assert.equal(clean.site, 'https://a.test');

  await assert.doesNotReject( checkedEntryValues(type, { site: 'mailto:a@b.test' }));
  await assert.rejects(checkedEntryValues(type, { site: 'javascript:alert(1)' }), (error) =>
    error.reason === 'customField.error.url' && error.field === 'values.site');
});

test('a content type’s fields are only what a field has, of kinds that exist', () => {
  const [field] = entryFieldsFrom([{ key: 'boss', name: 'Boss', type: 'metaobject_reference', contentTypeId: 't', extra: 1 }]);
  assert.deepEqual(field, { key: 'boss', name: 'Boss', type: 'metaobject_reference', required: false, description: null, contentTypeId: 't' });
  assert.throws(() => entryFieldsFrom([{ key: 'a', name: 'A', type: 'script' }]), { reason: 'customField.error.type' });
  assert.throws(() => entryFieldsFrom('no'), { reason: 'content.list.invalid' });
});
