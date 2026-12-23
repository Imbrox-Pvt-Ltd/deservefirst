/**
 * Content · tests/metaobject-references.test.mjs
 * An entry's file and entry fields may only name this store's own records.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { MetaobjectService } from '../../../../dist/modules/content/application/index.js';

const definition = {
  id: 'def', type: 'author', name: 'Author', description: null, displayNameKey: 'name', version: 1,
  fields: [
    { key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null },
    { key: 'photo', name: 'Photo', type: 'file_reference', required: false, description: null },
    { key: 'editor', name: 'Editor', type: 'metaobject_reference', required: false, description: null },
  ],
};

/** The repositories answer for this store only, as the real ones do. */
function serviceWith(held = {}) {
  const rows = new Map([['entry-here', { id: 'entry-here', definitionId: 'def', handle: 'a', values: { name: 'A', ...held }, status: 'draft', version: 1 }]]);
  const service = new MetaobjectService(
    { findById: async (id) => (id === 'def' ? definition : null) },
    {
      findById: async (id) => rows.get(id) ?? null,
      takenHandlesFor: async () => new Set(),
      insert: async (entry) => (rows.set(entry.id, entry), entry),
      update: async (entry) => (rows.set(entry.id, entry), entry),
    },
    { newId: () => 'new', slugify: (text) => text.toLowerCase(), disambiguate: (base) => base },
    async (fileId) => fileId === 'file-here',
  );
  return { service, rows };
}

const refused = (field) => (error) =>
  error.status === 422 && error.reason === 'metaobject.reference.unknown' && error.params.field === field;

test('an entry takes this store’s own file and entry', async () => {
  const { service } = serviceWith();
  const made = await service.createEntry({ definitionId: 'def', values: { name: 'B', photo: 'file-here', editor: 'entry-here' } });
  assert.equal(made.values.photo, 'file-here');
});

test('another store’s file or entry is refused on create and on update, and nothing is stored', async () => {
  const { service, rows } = serviceWith();
  await assert.rejects(service.createEntry({ definitionId: 'def', values: { name: 'B', photo: 'file-there' } }), refused('Photo'));
  await assert.rejects(service.createEntry({ definitionId: 'def', values: { name: 'B', editor: 'entry-there' } }), refused('Editor'));
  await assert.rejects(service.updateEntry('entry-here', 1, { values: { name: 'A', photo: 'file-there' } }), refused('Photo'));
  assert.equal(rows.size, 1);
  assert.equal(rows.get('entry-here').values.photo, undefined);
});

test('a reference the entry already holds does not stop the rest being edited', async () => {
  const { service } = serviceWith({ photo: 'file-deleted-since' });
  const saved = await service.updateEntry('entry-here', 1, { values: { name: 'Renamed', photo: 'file-deleted-since' } });
  assert.equal(saved.values.name, 'Renamed');
});
