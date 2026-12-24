/**
 * Content · tests/metaobject-references.test.mjs
 * An entry's file and entry fields may only name this store's own records.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NEW_CONTENT_TYPE } from '@deservefirst/contracts';

import { MetaobjectService } from '../../../../dist/modules/content/application/index.js';

const EDITOR = { userId: 'editor', canPublish: true, canSeeFiles: true };

const definition = {
  id: 'def', type: 'author', name: 'Author', description: null, displayNameKey: 'name', version: 1,
  hiddenFields: [], settings: NEW_CONTENT_TYPE,
  fields: [
    { key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null },
    { key: 'photo', name: 'Photo', type: 'file_reference', required: false, description: null },
    { key: 'editor', name: 'Editor', type: 'metaobject_reference', required: false, description: null, contentTypeId: 'def' },
    { key: 'team', name: 'Team', type: 'list.metaobject_reference', required: false, description: null, contentTypeId: 'def' },
  ],
};

/** The repositories answer for this store only, as the real ones do. */
function serviceWith(held = {}) {
  const rows = new Map([['entry-here', { id: 'entry-here', definitionId: 'def', handle: 'a', values: { name: 'A', ...held }, status: 'draft', version: 1 }],
    ['of-another-type', { id: 'of-another-type', definitionId: 'other', handle: 'o', values: {}, status: 'published', version: 1 }]]);
  const service = new MetaobjectService(
    { findById: async (id) => (id === 'def' ? definition : null), findByType: async () => null, insert: async (made) => made, update: async (made) => made, count: async () => 1 },
    {
      findById: async (id) => rows.get(id) ?? null,
      withIds: async (ids) => ids.flatMap((id) => rows.get(id) ?? []),
      takenHandlesFor: async () => new Set(),
      insert: async (entry) => (rows.set(entry.id, entry), entry),
      update: async (entry) => (rows.set(entry.id, entry), entry),
    },
    { newId: () => 'new', slugify: (text) => text.toLowerCase(), disambiguate: (base) => base, emit: async () => {} },
    async (fileId) => fileId === 'file-here',
  );
  return { service, rows };
}

const refused = (field) => (error) =>
  error.status === 422 && error.reason === 'metaobject.reference.unknown' && error.params.field === field;

test('an entry takes this store’s own file and entry', async () => {
  const { service } = serviceWith();
  const made = await service.createEntry({ definitionId: 'def', values: { name: 'B', photo: 'file-here', editor: 'entry-here' } }, EDITOR);
  assert.equal(made.values.photo, 'file-here');
});

test('another store’s file or entry is refused on create and on update, and nothing is stored', async () => {
  const { service, rows } = serviceWith();
  await assert.rejects(service.createEntry({ definitionId: 'def', values: { name: 'B', photo: 'file-there' } }, EDITOR), refused('Photo'));
  await assert.rejects(service.createEntry({ definitionId: 'def', values: { name: 'B', editor: 'entry-there' } }, EDITOR), refused('Editor'));
  await assert.rejects(service.updateEntry('entry-here', 1, { values: { name: 'A', photo: 'file-there' } }, EDITOR), refused('Photo'));
  assert.equal(rows.size, 2);
  assert.equal(rows.get('entry-here').values.photo, undefined);
});

test('a reference the entry already holds does not stop the rest being edited', async () => {
  const { service } = serviceWith({ photo: 'file-deleted-since' });
  const saved = await service.updateEntry('entry-here', 1, { values: { name: 'Renamed', photo: 'file-deleted-since' } }, EDITOR);
  assert.equal(saved.values.name, 'Renamed');
});

test('an entry of another type is refused, and every one of a list is asked about', async () => {
  const { service } = serviceWith();
  const make = (values) => service.createEntry({ definitionId: 'def', values: { name: 'B', ...values } }, EDITOR);
  await assert.rejects(make({ editor: 'of-another-type' }), refused('Editor'));
  await assert.rejects(make({ team: ['entry-here', 'entry-there'] }), refused('Team'));
  assert.deepEqual((await make({ team: ['entry-here'] })).values.team, ['entry-here']);
});

test('somebody who may not see files cannot attach one, and may still edit the rest', async () => {
  const { service } = serviceWith({ photo: 'file-here' });
  const reader = { canSeeFiles: false };
  await assert.rejects(service.createEntry({ definitionId: 'def', values: { name: 'B', photo: 'file-here' } }, reader), refused('Photo'));
  assert.equal((await service.updateEntry('entry-here', 1, { values: { name: 'C', photo: 'file-here' } }, reader)).values.name, 'C');
});

test('an entry field must name a content type of this store', async () => {
  const { service } = serviceWith();
  const make = (contentTypeId) => service.createDefinition({
    type: 'book', name: 'Book', fields: [{ key: 'by', name: 'By', type: 'metaobject_reference', required: false, description: null, contentTypeId }],
  });
  for (const id of [null, 'type-there']) {
    await assert.rejects(make(id), (error) => error.reason === 'content.error.fieldContentType' && error.params.field === 'By');
  }
  assert.equal((await make('def')).displayNameKey, null, 'an id cannot name an entry');
});
