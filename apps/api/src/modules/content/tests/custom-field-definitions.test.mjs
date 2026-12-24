/**
 * Content · tests/custom-field-definitions.test.mjs
 * A store's own fields: what may be added, what may change, what a delete keeps.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { FieldNameTakenError } from '../../../../dist/core/entity-toolkit/index.js';
import { CustomFieldService } from '../../../../dist/modules/content/application/index.js';

const PUBLISHER = { canPublish: true };
const SHAPER = { canPublish: false };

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
    deleted: async (owner) => rows.filter((row) => row.deleted && row.ownerEntity === owner),
  };
  /** What records hold, by definition id. */
  const held = new Map();
  const erased = [];
  const fields = new CustomFieldService(definitions, {
    contentTypeHere: async (id) => id === 'authors',
    emit: async (type, payload) => { emitted.push({ type, ...payload }); },
    values: () => ({ held: async () => held, erase: async (id) => void held.delete(id) }),
    erasures: { record: async (...one) => void erased.push(one), of: async () => [] },
  });
  /** As somebody who may publish, unless a test says otherwise. */
  const service = {
    list: (...asked) => fields.list(...asked),
    get: (id) => fields.get(id),
    create: (input, actor = PUBLISHER) => fields.create(input, actor),
    update: (id, version, patch, actor = PUBLISHER) => fields.update(id, version, patch, actor),
    delete: (id, actor = PUBLISHER) => fields.delete(id, actor),
  };
  return { service, fields, rows, emitted, definitions, held, erased };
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

const filled = (reach) => ({ records: 3, published: reach === 'draft' ? 0 : 1, reach });

test('what readers have of a field is for somebody who may publish, while published records fill it', async () => {
  const text = (more = {}) => field({ key: 'mood', type: 'single_line_text', rules: { choices: ['Calm', 'Loud'], maxLength: 9 }, ...more });
  for (const [reach, reason] of [['live', 'content.live.always'], ['scheduled', 'content.live.scheduled'], ['draft', null], [null, null]]) {
    const may = async (work) => {
      if (reason) await assert.rejects(work(SHAPER), { status: 403, reason });
      // A right nobody stated is no right.
      if (reason) await assert.rejects(work(undefined), { status: 403, reason });
      return work(reason ? PUBLISHER : SHAPER);
    };
    const { fields, held, erased } = store();
    const { id } = await fields.create(text(), SHAPER);
    if (reach) held.set(id, filled(reach));
    let version = 1;
    const change = (patch, actor) => fields.update(id, version, patch, actor);
    const done = async (work) => { ({ version } = await work); };

    // Nothing readers get: free for whoever manages fields.
    for (const patch of [{ name: 'Mood' }, { description: 'Ours' }, { pinned: false }, { filterable: true }, { rules: { choices: ['Loud', 'Calm'], maxLength: 20 } }]) {
      await done(change(patch, SHAPER));
    }
    await done(may((actor) => change({ rules: { choices: ['Calm'] } }, actor)));
    await done(may((actor) => change({ onStorefront: false }, actor)));
    // While it is private, readers have nothing of it.
    await done(change({ rules: {} }, SHAPER));
    await done(may((actor) => change({ onStorefront: true }, actor)));
    await may((actor) => fields.delete(id, actor));

    await fields.create(text({ type: 'integer', rules: {} }), SHAPER).then((other) => fields.delete(other.id, SHAPER));
    await may((actor) => fields.create(text(), actor));
    await fields.delete(id, PUBLISHER);
    // Put back for staff alone, it shows nobody anything, and may go again.
    assert.equal((await fields.create(text({ onStorefront: false }), SHAPER)).id, id);
    await fields.delete(id, SHAPER);
    if (!reach) continue;

    assert.deepEqual((await fields.hidden('article')).map(({ published }) => published), [reason ? 1 : 0]);
    if (reason) await assert.rejects(fields.eraseHidden('article', id, 3, SHAPER), { status: 403, reason });
    await assert.rejects(fields.eraseHidden('article', id, 2, PUBLISHER), { reason: 'customField.error.held' });
    assert.deepEqual(erased, []);
    await fields.eraseHidden('article', id, 3, reason ? PUBLISHER : SHAPER);
    assert.deepEqual(erased, [[id, 'Reading time', 3]]);
  }
});
