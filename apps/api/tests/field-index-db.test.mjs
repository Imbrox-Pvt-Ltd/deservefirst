/**
 * apps/api · tests/field-index-db.test.mjs
 * The value and reference indexes over real tables: that they always say what
 * the records say, and that nobody but the store itself is answered from them.
 *
 * The same on MySQL and Postgres. Each runs when it is named: DATABASE_URL
 * with API_TEST_URL for one, DF_TEST_PG_DATABASE for the other.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';

import { EMPTY_LIST_QUERY, parseListQuery } from '@deservefirst/contracts';

import { mysqlStores, newStore, postgresStores, shopOn, within } from './content-stores.mjs';
import { OWN_API_WANTED } from './own-api.mjs';
import { skipNote } from './stack.mjs';

const pg = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
const ENGINES = [
  { name: 'MySQL', skip: !OWN_API_WANTED && skipNote('stack', 'API_TEST_URL and DATABASE_URL'), open: () => mysqlStores('_fields') },
  { name: 'Postgres', skip: !pg && skipNote('Postgres database', 'DF_TEST_PG_DATABASE'), open: () => postgresStores(pg, 'field_index_check') },
];

const field = (key, type, more = {}) => ({ key, name: key, type, required: false, description: null, ...more });
const FIELDS = [
  field('name', 'single_line_text', { filterable: true }),
  field('stars', 'integer', { filterable: true }),
  field('day', 'date', { filterable: true }),
  field('sku', 'single_line_text', { filterable: true, uniqueValues: true }),
  field('photo', 'file_reference', { filterable: true }),
];
const EDITOR = { userId: 'u1', canPublish: true };
const listOf = (address) => ({ ...EMPTY_LIST_QUERY, ...parseListQuery(new URLSearchParams(address)) });

for (const engine of ENGINES) {
  const { skip } = engine;
  describe(`field index on ${engine.name}`, { skip, concurrency: 1, timeout: 300_000 }, () => {
    let stores;
    let shop;
    let types = 0;
    before(async () => { stores = await engine.open(); shop = shopOn(stores); });
    after(() => stores?.end());

    const type = (fields = FIELDS, from = shop) =>
      from.service.createDefinition({ type: `type_${++types}`, name: 'Type', fields, displayNameKey: fields[0].key });
    const entry = (definitionId, values, from = shop) => from.service.createEntry({ definitionId, values }, EDITOR);
    const namesFrom = async (typeId, address, from = shop) => {
      const { query, ...narrowed } = await from.lists.refine({ kind: 'entry', typeId }, listOf(address));
      const { entries } = await from.service.listEntries(typeId, query, narrowed);
      return { names: entries.nodes.map(({ values }) => values.name), ids: entries.nodes.map(({ id }) => id), page: entries.pageInfo, total: entries.totalCount };
    };
    const names = namesFrom;
    const finish = async (scope, from = shop) => { while (await from.index.advance(scope)); };

    const rowsIn = async () =>
      (await shop.query.table('content_field_values').select('owner_id', 'field_key', 'position', 'text_value', 'number_value', 'date_value', 'unique_value').get())
        .map((row) => [row.owner_id, row.field_key, row.position, row.text_value, row.number_value === null ? null : Number(row.number_value), row.date_value && new Date(row.date_value).toISOString(), row.unique_value].join('|')).sort();
    const pointsIn = async () =>
      (await shop.query.table('content_references').select('owner_id', 'field_key', 'target_kind', 'target_id').get())
        .map((row) => Object.values(row).join('|')).sort();
    /** What the index holds, and what it holds when it is made again from the records alone. */
    const agrees = async (...typeIds) => {
      const held = [await rowsIn(), await pointsIn()];
      await shop.query.table('content_field_values').where('owner_kind', 'entry').delete();
      await shop.query.table('content_references').where('owner_kind', 'entry').delete();
      for (const typeId of typeIds) {
        await shop.query.table('content_index_runs').where('scope', typeId).update({ built_plan: null, last_owner_id: null });
        await finish({ kind: 'entry', typeId });
      }
      assert.deepEqual(held, [await rowsIn(), await pointsIn()]);
      return held;
    };

    // When few can match they are named, and else the list is walked: more than 0 is many here.
    for (const few of [undefined, 0]) test(`a list is narrowed, sorted and paged by a field, ${few === 0 ? 'walking' : 'naming the few'}, and another store sees none of it`, () => {
      const here = newStore();
      const lists = shopOn(stores, { few });
      const names = (typeId, address) => namesFrom(typeId, address, lists);
      return within(here, async () => {
        const { id } = await type();
        const stars = [3, 1, null, 2, 3, null, 1, 2, 3];
        for (const [at, value] of stars.entries()) {
          await entry(id, { name: `Entrée ${at}`, stars: value, day: `2026-01-0${at + 1}`, sku: `S${at}`, photo: at % 2 ? `file-${at}` : null });
        }
        const of = async (address) => (await names(id, address)).names.map((name) => Number(name.at(-1))).sort();
        assert.deepEqual(await of('query=values.stars:3'), [0, 4, 8]);
        assert.deepEqual(await of('query=values.stars:>=2'), [0, 3, 4, 7, 8]);
        assert.deepEqual(await of('query=values.stars:!*'), [2, 5]);
        assert.deepEqual(await of('query=values.name:"entree 4"'), [4]);
        assert.deepEqual(await of('query=values.name:!"ENTRÉE 4"'), [0, 1, 2, 3, 5, 6, 7, 8]);
        assert.deepEqual(await of('query=values.day:>=2026-01-03 values.day:<=2026-01-05'), [2, 3, 4]);
        assert.deepEqual(await of('query=values.photo:*'), [1, 3, 5, 7]);
        assert.deepEqual(await of('query=values.photo:file-3 values.stars:2'), [3]);
        assert.deepEqual(await of('query=values.stars:lots'), []);

        // Counted by the index or by the records, on whichever page: as many as there are.
        for (const [address, total] of [
          ['query=values.stars:>=2', 5], ['query=values.stars:!3', 6], ['query=values.stars:!3 values.day:>=2026-01-03', 5],
          ['query=status:draft values.stars:>=2&order=values.stars asc', 5], ['query=values.stars:>=2&order=values.stars desc', 5],
          ['query=status:published values.stars:3', 0], ['query=entree values.stars:3', 3],
        ]) {
          const first = await names(id, `${address}&total=true&limit=2`);
          assert.equal(first.total, total, address);
          if (first.page.hasNextPage) assert.equal((await names(id, `${address}&total=true&limit=2&after=${first.page.endCursor}`)).total, total, address);
        }

        for (const direction of ['asc', 'desc']) {
          const order = `order=values.stars ${direction}&limit=2`;
          const seen = [];
          const starts = [];
          let step = await names(id, order);
          for (;;) {
            seen.push(...step.names);
            starts.push(step.page.startCursor);
            if (!step.page.hasNextPage) break;
            step = await names(id, `${order}&after=${step.page.endCursor}`);
          }
          const values = seen.map((name) => stars[Number(name.at(-1))]);
          const filled = values.filter((value) => value !== null);
          assert.equal(new Set(seen).size, 9);
          assert.deepEqual(values.slice(-2), [null, null]);
          assert.deepEqual(filled, [...filled].sort((one, other) => (direction === 'asc' ? one - other : other - one)));
          const back = [];
          for (let before = starts.at(-1); before; ) {
            const page = await names(id, `${order}&before=${before}`);
            back.unshift(...page.names);
            before = page.page.hasPreviousPage ? page.page.startCursor : null;
          }
          assert.deepEqual(back, seen.slice(0, back.length));
          assert.equal(back.length, 8);
        }
        await assert.rejects(names(id, 'query=values.nope:1'), { name: 'UnknownFilterFieldError' });
        await assert.rejects(names(id, 'order=values.photo asc'), { name: 'UnknownSortFieldError' });

        await within(newStore(), async () => {
          await assert.rejects(names(id, 'query=values.stars:3'), { name: 'UnknownFilterFieldError' });
          assert.deepEqual(await rowsIn(), []);
          assert.deepEqual(await shop.lists.usesOf({ kind: 'file', id: 'file-3' }), []);
        });
        assert.deepEqual((await shop.lists.usesOf({ kind: 'file', id: 'file-3' })).map(({ kind, parentId, title }) => [kind, parentId, title]), [['metaobject', id, 'Entrée 3']]);
        await agrees(id);
      });
    });

    test('of people who store one value at the same moment, one does', () =>
      within(newStore(), async () => {
        const { id } = await type();
        for (let round = 0; round < 5; round += 1) {
          const tries = await Promise.allSettled(Array.from({ length: 6 }, (_, at) => entry(id, { name: `N${at}`, sku: `R${round}` })));
          const lost = tries.filter(({ status }) => status === 'rejected').map(({ reason }) => reason);
          assert.equal(lost.length, 5, lost.map(String).join('\n'));
          const winner = tries.find(({ status }) => status === 'fulfilled').value;
          for (const refusal of lost) {
            assert.deepEqual([refusal.field, refusal.reason, refusal.params], ['values.sku', 'content.error.valueTaken', { field: 'sku', name: winner.displayName }], refusal.stack);
          }
        }
        assert.equal(await shop.entries.countFor(id), 5);

        const held = await entry(id, { name: 'Held', sku: 'once' });
        await entry(id, { name: 'Capital', sku: 'ONCE' });
        const again = await shop.service.updateEntry(held.id, 1, { values: { name: 'Held still', sku: 'once' } }, EDITOR);
        assert.equal(again.version, 2);
        await shop.service.deleteEntry(held.id, EDITOR);
        await entry(id, { name: 'Next', sku: 'once' });
        const known = (source, values) => shop.index.taken({ kind: 'entry', typeId: id }, source, values);
        const [next] = (await names(id, 'query=values.name:Next')).ids;
        assert.deepEqual([...await known('sku', ['once', 'nobody', '', 'R1x'])], [['once', next]]);
        assert.deepEqual([...await known('name', ['Next'])], []);
        assert.deepEqual([...await within(newStore(), () => known('sku', ['once']))], []);
        await agrees(id);
      }));

    test('a save that fails at any statement leaves record and index as they were', () =>
      within(newStore(), async () => {
        const other = await type();
        const { id } = await type([...FIELDS, field('kin', 'list.metaobject_reference', { filterable: true, contentTypeId: other.id })]);
        const one = await entry(other.id, { name: 'One', stars: 1, sku: 'a', photo: 'f1' });
        const two = await entry(id, { name: 'Two', stars: 2, sku: 'b', kin: [one.id] });
        const before = [await rowsIn(), await pointsIn(), await shop.entries.findById(two.id)];

        let failures = 0;
        for (let at = 1; ; at += 1) {
          let left = at;
          const broken = shopOn(stores, { spoil: () => { if (--left === 0) throw new Error('lost connection'); } });
          const saved = await broken.service.updateEntry(two.id, 1, { values: { name: 'Changed', stars: 9, sku: 'c', kin: [] } }, EDITOR).then(() => true, (error) => {
            assert.match(error.message, /lost connection/);
            return false;
          });
          if (saved) break;
          failures += 1;
          assert.deepEqual([await rowsIn(), await pointsIn(), await shop.entries.findById(two.id)], before, `after failing at statement ${at}`);
        }
        assert.ok(failures > 8, `only ${failures} statements could fail`);
        assert.deepEqual((await names(id, 'query=values.stars:9')).names, ['Changed']);
        await agrees(id, other.id);
      }));

    test('a build stops and goes on elsewhere, while people save, and lists wait for it', () =>
      within(newStore(), async () => {
        const plain = FIELDS.map((one) => ({ ...one, filterable: false, uniqueValues: false }));
        const { id } = await type(plain);
        const scope = { kind: 'entry', typeId: id };
        const made = [];
        for (let at = 0; at < 430; at += 1) made.push({ at, id: `${String(at).padStart(4, '0')}-${id}` });
        await shop.query.table('metaobject_entries').insert(made.map((row) => ({
          id: row.id, definition_id: id, handle: `h-${row.at}`, status: 'draft', version: 1,
          values: JSON.stringify({ name: `N${row.at}`, stars: row.at % 5, sku: `S${row.at % 429}` }),
        })));

        const definition = await shop.service.getDefinition(id);
        await shop.service.updateDefinition(id, definition.version, { fields: FIELDS }, EDITOR);
        assert.deepEqual(await shop.index.state(scope).then(({ ready, done, total }) => [ready, done, total]), [false, 200, 430]);
        await assert.rejects(names(id, 'query=values.stars:3'), { reason: 'content.error.listBuilding', params: { done: 200, total: 430 } });

        const another = shopOn(stores);
        await Promise.all([
          finish(scope, another),
          finish(scope),
          ...[1, 250, 420].map((at) => shop.service.updateEntry(made[at].id, 1, { values: { name: `N${at}`, stars: 100, sku: `S${at}` } }, EDITOR)),
          entry(id, { name: 'New', stars: 100, sku: 'new' }),
        ]);
        const state = await shop.index.state(scope);
        assert.deepEqual([state.ready, state.done >= 430, state.repeated], [true, true, 1]);
        assert.deepEqual((await names(id, 'query=values.stars:100')).names.sort(), ['N1', 'N250', 'N420', 'New']);

        // Two had one value before it had to be different: the later can be saved, not copied.
        const later = made[429];
        const shown = await shop.service.updateEntry(later.id, 1, { status: 'published' }, EDITOR);
        assert.equal(shown.status, 'published');
        await assert.rejects(shop.service.updateEntry(made[5].id, 1, { values: { name: 'N5', sku: 'S0' } }, EDITOR), { reason: 'content.error.valueTaken' });
        await shop.service.updateEntry(later.id, 2, { values: { name: 'N429', sku: 'own' } }, EDITOR);
        await agrees(id);
      }));

    test('entries are called by the field that names them now, and a deleted type leaves nothing', () =>
      within(newStore(), async () => {
        const { id, version } = await type();
        const { id: entryId } = await entry(id, { name: 'Called', sku: 'Numbered', stars: 1, photo: 'f' });
        await shop.service.updateDefinition(id, version, { displayNameKey: 'sku' }, EDITOR);
        const renamed = await shop.entries.findById(entryId);
        assert.deepEqual([renamed.displayName, renamed.version], ['Numbered', 1]);

        assert.equal(await shop.index.isWhole(), false);
        await shop.index.build();
        assert.equal(await shop.index.isWhole(), true);
        await shop.service.deleteDefinition(id, 1, EDITOR);
        await finish({ kind: 'entry', typeId: id });
        assert.deepEqual([await rowsIn(), await pointsIn()], [[], []]);
        assert.equal(await shop.query.table('content_index_runs').where('scope', id).count(), 0);
      }));

    test('pages are listed by the fields the store gave them', () => {
      let fields = [];
      const own = shopOn(stores, { pageFields: () => fields });
      const stars = { id: `f-${newStore()}`, owner: 'page', namespace: 'custom', key: 'stars', name: 'Stars', description: null, type: 'integer', contentTypeId: null, onStorefront: false, version: 1 };
      return within(newStore(), async () => {
        fields = [stars];
        const low = await own.pages.create({ title: 'Low', fields: { 'custom.stars': 1 } });
        await own.pages.create({ title: 'High', fields: { 'custom.stars': 5 } });
        await own.pages.create({ title: 'None' });
        fields = [{ ...stars, filterable: true }];
        await own.index.fieldsChanged('page');
        const titles = async (address) => {
          const { query, conditions, ...extras } = await own.lists.refine({ kind: 'page' }, listOf(address));
          return (await own.pageRows.list(query, conditions, extras)).nodes.map(({ title }) => title);
        };
        assert.deepEqual(await titles('order=fields.custom.stars desc'), ['High', 'Low', 'None']);
        assert.deepEqual(await titles('query=fields.custom.stars:>=2'), ['High']);
        await own.pages.update(low.id, 1, { fields: { 'custom.stars': 9 } }, EDITOR);
        assert.deepEqual(await titles('order=fields.custom.stars desc'), ['Low', 'High', 'None']);
        await own.pages.delete(low.id, EDITOR);
        assert.deepEqual(await titles('query=fields.custom.stars:*'), ['High']);
      });
    });
  });
}
