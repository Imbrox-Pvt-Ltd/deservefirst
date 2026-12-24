/**
 * Content · tests/content-types.test.mjs
 * Who may show an entry to readers, what a removed field leaves behind, and
 * what a type may switch on.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NEW_CONTENT_TYPE } from '@deservefirst/contracts';

import { MetaobjectService, NO_EXTRAS } from '../../../../dist/modules/content/application/index.js';
import { entryReach } from '../../../../dist/modules/content/application/entry-live.js';
import { changesWhatReadersSee } from '../../../../dist/modules/content/application/type-live.js';
import { refittedValues, settingsFrom } from '../../../../dist/modules/content/domain/index.js';

const NOW = new Date('2027-03-01T12:00:00Z');
const LATER = new Date('2027-03-02T12:00:00Z');
const AUTHOR = { userId: 'author', canPublish: false };
const EDITOR = { userId: 'editor', canPublish: true };

const text = (key, more = {}) => ({ key, name: key, type: 'single_line_text', required: false, description: null, ...more });

function shop({ taken = null, index = NO_EXTRAS.index } = {}) {
  const types = new Map();
  const rows = new Map();
  const events = [];
  let made = 0;
  const live = (map) => [...map.values()];
  const stored = (map) => ({
    findById: async (id) => map.get(id) ?? null,
    insert: async (one) => (map.set(one.id, one), one),
    update: async (one) => (map.set(one.id, one), one),
    softDelete: async (id) => void map.delete(id),
  });
  const service = new MetaobjectService(
    {
      ...stored(types),
      findByType: async (type) => live(types).find((one) => one.type === type) ?? null,
      findByAddress: async (address) => live(types).find((one) => one.settings.address === address) ?? null,
      count: async () => types.size,
    },
    {
      ...stored(rows),
      withIds: async () => [],
      takenHandlesFor: async () => new Set(),
      countFor: async (id) => live(rows).filter((one) => one.definitionId === id).length,
      reachOf: async (id, now) => {
        const reaches = live(rows).filter((one) => one.definitionId === id).map((one) => entryReach(one, now));
        return ['live', 'scheduled'].find((reach) => reaches.includes(reach)) ?? 'draft';
      },
      countPublishedHolding: async (id, key) =>
        live(rows).filter((one) => one.definitionId === id && one.status === 'published' && one.values[key] !== undefined).length,
      countHolding: async (id, key) => live(rows).filter((one) => one.definitionId === id && one.values[key] !== undefined).length,
      eraseValues: async () => {},
      changeFieldTypes: async (next, _version, changes) => {
        const count = live(rows).filter((one) => refittedValues(changes, one.values).misfits.length > 0).length;
        if (count > 0) return { key: changes[0].to.key, count };
        types.set(next.id, next);
        return null;
      },
      softDeleteAllOf: async (id) => live(rows).filter((one) => one.definitionId === id).forEach((one) => rows.delete(one.id)),
    },
    { newId: () => `id${++made}`, slugify: (word) => word.toLowerCase(), disambiguate: (base) => base, emit: async (name) => void events.push(name) },
    async () => true,
    { ...NO_EXTRAS, index, now: () => NOW, addresses: { takenBy: async () => taken } },
  );
  const type = (more = {}) => service.createDefinition({ type: `t${made}`, name: 'Recipe', fields: [text('name'), text('note')], ...more });
  return { service, type, types, rows, events };
}

const refusedPublish = { status: 403, reason: 'access.denied.permissionMissing' };

test('an author writes entries and cannot decide what readers see, by any way in', async () => {
  const { service, type, rows } = shop();
  const { id: definitionId } = await type();
  const values = { name: 'Pie' };
  await assert.rejects(service.createEntry({ definitionId, values, status: 'published' }, AUTHOR), refusedPublish);
  await assert.rejects(service.createEntry({ definitionId, values, status: 'published', publishedAt: LATER }, AUTHOR), refusedPublish);
  assert.equal(rows.size, 0);

  const draft = await service.createEntry({ definitionId, values }, AUTHOR);
  assert.equal(draft.status, 'draft');
  await assert.rejects(service.updateEntry(draft.id, 1, { status: 'published' }, AUTHOR), refusedPublish);

  const live = await service.updateEntry(draft.id, 1, { status: 'published' }, EDITOR);
  assert.deepEqual([live.publishedAt, live.announcedAt], [NOW, NOW]);
  const refusedLive = { status: 403, reason: 'content.live.live' };
  await assert.rejects(service.updateEntry(draft.id, 2, { status: 'draft' }, AUTHOR), refusedLive);
  await assert.rejects(service.updateEntry(draft.id, 2, { publishedAt: LATER }, AUTHOR), refusedLive);
  await assert.rejects(service.updateEntry(draft.id, 2, { values: { name: 'Better pie' }, status: 'published' }, AUTHOR), refusedLive);
  // A right nobody stated is no right.
  await assert.rejects(service.updateEntry(draft.id, 2, { values: { name: 'Better pie' } }, { userId: null }), refusedLive);
});

test('an entry with a date to come is not announced, and hiding it forgets the date', async () => {
  const { service, type, events } = shop();
  const { id: definitionId } = await type();
  const planned = await service.createEntry({ definitionId, values: { name: 'Pie' }, status: 'published', publishedAt: LATER }, EDITOR);
  assert.equal(service.isLive(planned), false);
  assert.equal(planned.announcedAt, null);
  assert.ok(!events.includes('content.entry.published'));
  assert.equal((await service.updateEntry(planned.id, 1, { status: 'draft' }, EDITOR)).publishedAt, null);
});

test('an entry readers already see from before dates were kept counts as live', async () => {
  const { service, type, rows } = shop();
  const { id: definitionId } = await type();
  const old = await service.createEntry({ definitionId, values: { name: 'Pie' }, status: 'published' }, EDITOR);
  rows.set(old.id, { ...old, publishedAt: null });
  await assert.rejects(service.updateEntry(old.id, 1, { values: { name: 'Pies' } }, AUTHOR), { reason: 'content.live.live' });
  assert.equal((await service.updateEntry(old.id, 1, { values: { name: 'Pies' } }, EDITOR)).values.name, 'Pies');
});

test('a field taken off a type keeps what entries hold, through later saves, until it is put back', async () => {
  const { service, type, rows } = shop();
  const made = await type({ settings: { seoTitleKey: 'note' } });
  const entry = await service.createEntry({ definitionId: made.id, values: { name: 'Pie', note: 'Secret' } }, EDITOR);
  const without = await service.updateDefinition(made.id, 1, { fields: [text('name')] }, EDITOR);
  assert.deepEqual(without.hiddenFields.map(({ key }) => key), ['note']);
  assert.equal(without.settings.seoTitleKey, null);

  await service.updateEntry(entry.id, 1, { values: { name: 'Pies' } }, EDITOR);
  assert.deepEqual(rows.get(entry.id).values, { note: 'Secret', name: 'Pies' });
  assert.ok(!rows.get(entry.id).searchText.includes('Secret'));
  await assert.rejects(service.updateEntry(entry.id, 2, { values: { name: 'P', note: 'x' } }, EDITOR), { reason: 'content.field.unknown' });

  await assert.rejects(
    service.updateDefinition(made.id, 2, { fields: [text('name'), text('note', { type: 'integer' })] }, EDITOR),
    { reason: 'content.error.fieldValuesDoNotFit', params: { field: 'note', count: 1 } },
  );
  const back = await service.updateDefinition(made.id, 2, { fields: [text('name'), text('note')] }, EDITOR);
  assert.deepEqual(back.hiddenFields, []);
  assert.equal(rows.get(entry.id).values.note, 'Secret');
});

test('a type is deleted only by somebody who was told how many entries go with it', async () => {
  const { service, type, types, rows, events } = shop();
  const { id } = await type();
  await service.createEntry({ definitionId: id, values: { name: 'Pie' } }, EDITOR);
  for (const seen of [-1, 0, 2]) {
    await assert.rejects(service.deleteDefinition(id, seen, EDITOR), (error) => error.reason === 'content.error.typeInUse' && error.params.count === 1);
  }
  await service.deleteDefinition(id, 1, EDITOR);
  assert.deepEqual([types.size, rows.size, events.at(-1)], [0, 0, 'content.definition.deleted']);
});

test('what readers see of a type takes the right to publish while entries are live or planned, and nothing else does', async () => {
  const fields = [text('name'), text('note'), text('old')];
  const refused = { always: { status: 403, reason: 'content.live.always' }, scheduled: { status: 403, reason: 'content.live.scheduled' } };
  for (const [when, reach] of [[{ status: 'published' }, 'always'], [{ status: 'published', publishedAt: LATER }, 'scheduled'], [{}, null]]) {
    const { service, type } = shop();
    const { id } = await type({ fields, settings: { hasPages: true, address: 'recipes', onStorefront: true } });
    await service.createEntry({ definitionId: id, values: { name: 'Pie', old: 'x' }, ...when }, EDITOR);
    const kept = [text('name'), text('note')];
    const { version } = await service.updateDefinition(id, 1, { fields: kept }, EDITOR);
    const change = (patch, who = AUTHOR) => service.updateDefinition(id, version, patch, who);

    // Allowed whatever is live: none of it changes what is published.
    await change({ fields: [text('note', { description: 'Hint' }), text('name', { rules: { maxLength: 90 } }), text('extra')], description: 'For cooks' });
    await change({ fields: kept }, EDITOR);

    const seen = [
      { settings: { hasPages: false } }, { settings: { onStorefront: false } }, { settings: { address: 'dishes' } },
      { settings: { listTemplateSuffix: 'wide' } }, { settings: { listTitle: 'Dishes' } }, { settings: { order: 'name' } },
      { name: 'Dish' }, { fields: [text('name')] }, { fields: [text('name'), text('note', { name: 'Hint' })] }, { displayNameKey: 'note' },
    ];
    if (reach === null) {
      for (const patch of seen) await change(patch);
      continue;
    }
    for (const patch of seen) await assert.rejects(change(patch), refused[reach], JSON.stringify(patch));
    // A right nobody stated is no right.
    await assert.rejects(change({ name: 'Dish' }, { userId: null }), refused[reach]);
    await assert.rejects(service.eraseHiddenField(id, 'old', 1, AUTHOR), refused[reach]);
    await assert.rejects(service.deleteDefinition(id, 1, AUTHOR), refused[reach]);
    await service.eraseHiddenField(id, 'old', 1, EDITOR);
    await service.deleteDefinition(id, 1, EDITOR);
  }
});

test('a field put back takes the right to publish when published entries hold something in it', async () => {
  for (const [entry, refused] of [
    [{ values: { name: 'Pie', note: 'Old' }, status: 'published' }, 'content.live.always'],
    [{ values: { name: 'Pie', note: 'Old' }, status: 'published', publishedAt: LATER }, 'content.live.scheduled'],
    [{ values: { name: 'Pie', note: 'Old' } }, null],
    [{ values: { name: 'Pie' }, status: 'published' }, null],
  ]) {
    const { service, type } = shop();
    const { id } = await type();
    await service.createEntry({ definitionId: id, ...entry }, EDITOR);
    await service.updateDefinition(id, 1, { fields: [text('name')] }, EDITOR);
    const back = () => service.updateDefinition(id, 2, { fields: [text('name'), text('note')] }, AUTHOR);
    if (refused) await assert.rejects(back(), { status: 403, reason: refused });
    else assert.equal((await back()).fields.length, 2);
  }
});

test('opening a type to themes and turning its pages on show readers something new', async () => {
  for (const [before, after] of [
    [{ onStorefront: false }, { onStorefront: true }],
    [{ onStorefront: true, hasPages: false }, { hasPages: true, address: 'recipes' }],
  ]) {
    const { service, type } = shop();
    const { id } = await type({ settings: before });
    // Nothing to show yet.
    await service.updateDefinition(id, 1, { settings: after }, AUTHOR);
    await service.updateDefinition(id, 2, { settings: { ...before, address: null, hasPages: false } }, AUTHOR);
    await service.createEntry({ definitionId: id, values: { name: 'Pie' }, status: 'published' }, EDITOR);
    await assert.rejects(service.updateDefinition(id, 3, { settings: after }, AUTHOR), { status: 403, reason: 'content.live.always' });
    await service.updateDefinition(id, 3, { settings: after }, EDITOR);
  }
});

test('another kind of field is a change readers see, also when the field is put back', () => {
  const type = { name: 'R', displayNameKey: 'name', fields: [text('name')], hiddenFields: [text('old')], settings: NEW_CONTENT_TYPE };
  const seen = (fields) => changesWhatReadersSee(type, { ...type, fields });
  assert.equal(seen([text('name', { type: 'rich_text' })]), true);
  assert.equal(seen([text('name'), text('old', { type: 'integer' })]), true);
  assert.equal(seen([text('old'), text('name')]), false);
});

test('an address is spelled as addresses are, needed for pages, and nobody else’s', async () => {
  const { type } = shop();
  await assert.rejects(type({ settings: { hasPages: true } }), { reason: 'content.error.typeAddressMissing' });
  for (const address of ['Recipes', 'a/b', '-a', 'a--b', 'x'.repeat(101)]) {
    await assert.rejects(type({ settings: { address } }), { reason: 'content.error.typeAddress' });
  }
  await type({ settings: { address: 'recipes', hasPages: true } });
  await assert.rejects(type({ settings: { address: 'recipes' } }), { reason: 'content.error.typeAddressTaken' });
  await assert.rejects(shop({ taken: 'About us' }).type({ settings: { address: 'about' } }), (error) => error.params.name === 'About us');
});

test('settings are only ones there are, each of its own kind', () => {
  assert.equal(settingsFrom(undefined), undefined);
  assert.deepEqual(settingsFrom({ hasPages: true, address: ' recipes ', listTitle: '' }), { hasPages: true, address: 'recipes', listTitle: null });
  for (const sent of [[], 'x', { hasPages: 'false' }, { order: 'random' }, { invented: 1 }, { address: 5 }, { listTitle: 'x'.repeat(256) }]) {
    assert.throws(() => settingsFrom(sent), { reason: 'content.error.setting' });
  }
  assert.equal(NEW_CONTENT_TYPE.hasPages, false);
});

test('the index is given every save to wrap, and what it refuses is not stored', async () => {
  const wrapped = [];
  let refusing = false;
  const { service, type, rows, events } = shop({
    index: {
      ...NO_EXTRAS.index,
      saving: async (owner, fields, write) => {
        wrapped.push([owner.kind, fields.map(({ fieldKey, value }) => [fieldKey.split('.')[1], value])]);
        if (refusing) throw new Error('taken');
        return write();
      },
    },
  });
  const { id: definitionId } = await type();
  const entry = await service.createEntry({ definitionId, values: { name: 'Pie' } }, EDITOR);
  assert.deepEqual(wrapped, [['entry', [['name', 'Pie'], ['note', null]]]]);
  refusing = true;
  const told = events.length;
  await assert.rejects(service.updateEntry(entry.id, 1, { values: { name: 'Cake' } }, EDITOR), /taken/);
  assert.equal(rows.get(entry.id).values.name, 'Pie');
  assert.equal(events.length, told);
});
