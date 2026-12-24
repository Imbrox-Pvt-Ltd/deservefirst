/**
 * Content · tests/custom-field-definitions.test.mjs
 * A store's own fields: what may be added, what may change, what a delete keeps.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FieldNameTakenError } from '../../../../dist/core/entity-toolkit/index.js';
import { CustomFieldService } from '../../../../dist/modules/content/application/index.js';

/** One store's definitions, with the promises the real table keeps. */
function store() {
  const rows = [];
  const emitted = [];
  const live = (row) => !row.deleted;
  const definitions = {
    list: async (owners) => rows.filter((row) => live(row) && owners.includes(row.ownerEntity)),
    find: async (id) => rows.find((row) => live(row) && row.id === id) ?? null,
    named: async (owner, namespace, key) =>
      rows.filter((row) => row.ownerEntity === owner && row.namespace === namespace && row.key === key),
    insert: async (field) => {
      const row = { ...field, id: `f${rows.length + 1}`, version: 1, deleted: false };
      rows.push(row);
      return row;
    },
    update: async (field, version, { revive = false } = {}) => {
      const at = rows.findIndex((row) => row.id === field.id && row.version === version && row.deleted === revive);
      if (at < 0) return false;
      rows[at] = { ...field, version: version + 1, deleted: false };
      return true;
    },
    remove: async (id) => { rows.find((row) => row.id === id).deleted = true; },
  };
  const service = new CustomFieldService(definitions, {
    contentTypeHere: async (id) => id === 'authors',
    emit: async (type, payload) => { emitted.push({ type, ...payload }); },
  });
  return { service, rows, emitted, definitions };
}

const field = (more = {}) => ({
  owner: 'article', namespace: 'custom', key: 'reading_time', name: 'Reading time', description: null,
  type: 'integer', contentTypeId: null, onStorefront: true, ...more,
});
const refused = (reason) => (error) => error.status === 422 && error.reason === reason;

test('a field is added, read back and announced', async () => {
  const { service, emitted } = store();
  const made = await service.create(field({ name: '  Reading time ' }));
  assert.equal(made.name, 'Reading time');
  assert.deepEqual((await service.list('article')).map(({ key, type }) => [key, type]), [['reading_time', 'integer']]);
  assert.deepEqual(await service.list('page'), []);
  assert.deepEqual(emitted, [{ type: 'content.field_definition.changed', definitionId: made.id, owner: 'article' }]);
});

test('what a field may be is refused by name', async () => {
  const { service } = store();
  const tries = [
    [{ name: ' ' }, 'content.error.nameRequired'],
    [{ name: 'x'.repeat(256) }, 'customField.error.tooLong'],
    [{ key: 'Reading-Time' }, 'customField.error.identifier'],
    [{ namespace: '1st' }, 'customField.error.identifier'],
    [{ type: 'money' }, 'customField.error.type'],
    [{ type: 'metaobject_reference' }, 'customField.error.contentType'],
    [{ type: 'metaobject_reference', contentTypeId: 'another-stores' }, 'customField.error.contentType'],
    [{ contentTypeId: 'authors' }, 'customField.error.contentTypeUnused'],
  ];
  for (const [change, reason] of tries) await assert.rejects(service.create(field(change)), refused(reason));
});

test('a field that asks for a place on the form gets one, or is told there is none', async () => {
  const { service, rows } = store();
  for (let at = 0; at < 50; at += 1) await service.create(field({ key: `k${at}`, pinned: true }));
  await assert.rejects(service.create(field({ key: 'over', pinned: true })), (error) =>
    refused('customField.error.pinned')(error) && error.field === 'pinned' && error.params.max === 50);
  assert.equal(rows.length, 50, 'nothing was added');
  assert.equal((await service.create(field({ key: 'over', pinned: false }))).pinned, false);
  // Somebody who did not ask gets the field, behind the button.
  assert.equal((await service.create(field({ key: 'quiet' }))).pinned, false);
});

test('one record kind has a key once, and another kind may use it too', async () => {
  const { service } = store();
  await service.create(field());
  await assert.rejects(service.create(field()), refused('customField.error.taken'));
  await service.create(field({ owner: 'page' }));
});

test('two people adding the same field at once: the second is told it exists', async () => {
  const { service, definitions } = store();
  definitions.insert = async () => { throw new FieldNameTakenError('Article.custom.reading_time'); };
  await assert.rejects(service.create(field()), refused('customField.error.taken'));
});

test('a stale change is a conflict and changes nothing', async () => {
  const { service } = store();
  const made = await service.create(field());
  const saved = await service.update(made.id, 1, { onStorefront: false });
  assert.equal(saved.version, 2);
  await assert.rejects(service.update(made.id, 1, { name: 'Mine' }), (error) => error.status === 409);
  assert.equal((await service.get(made.id)).name, 'Reading time');
});

test('the same field added again takes the deleted one back; a different one does not', async () => {
  const { service } = store();
  const first = await service.create(field());
  await service.delete(first.id);
  await assert.rejects(service.get(first.id), (error) => error.status === 404);

  const other = await service.create(field({ type: 'single_line_text' }));
  assert.notEqual(other.id, first.id, 'a number’s values must not come back as text');
  await service.delete(other.id);

  const again = await service.create(field({ name: 'Minutes' }));
  assert.equal(again.id, first.id);
  assert.equal(again.name, 'Minutes');
});

test('a kind of record holds a limited number of fields', async () => {
  const { service } = store();
  for (let at = 0; at < 256; at += 1) await service.create(field({ key: `f${at}` }));
  await assert.rejects(service.create(field()), refused('customField.error.tooMany'));
});
