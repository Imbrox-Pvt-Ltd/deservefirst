/**
 * apps/api · tests/entry-import-postgres.test.mjs
 * An import on Postgres: previewed, run, taken up again, undone.
 *
 * MySQL is held to more by entry-import.e2e, over HTTP. Here the same service
 * and repositories run on the other database's tables and types.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { after, before, test } from 'node:test';

import { disambiguateHandle, slugifyHandle } from '../dist/core/entity-toolkit/index.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { EntryImportService, MetaobjectService } from '../dist/modules/content/application/index.js';
import {
  openEntryFile, SqlDefinitionRepository, SqlEntryFileNames, SqlEntryImports, SqlEntryRepository, SqlRecordLabels,
} from '../dist/modules/content/infrastructure/index.js';
import { postgresSchema } from './own-postgres.mjs';

const { skip, psql, insert, executor, create, drop } = postgresSchema('entry_import_check', [
  'metaobject_definitions', 'metaobject_entries', 'content_imports', 'content_import_rows', 'pages', 'blogs', 'blog_posts',
]);

let store;
let imports;
let metaobjects;
const actor = { userId: 'u1' };
const inStore = (id, work) => withRequestContext(jobContext(id), work);
const settled = async (id) => {
  for (let tries = 0; tries < 600; tries += 1) {
    const now = await imports.get(id);
    if (!now.busy) return now;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error('it never ended');
};
const values = () => JSON.parse(psql("SELECT json_object_agg(handle, \"values\") FROM metaobject_entries WHERE deleted_at IS NULL AND store_id = 's1' AND definition_id = 't1'") || '{}');

before(() => {
  if (skip) return;
  create();
  const fields = JSON.stringify([
    { key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null },
    { key: 'page', name: 'Page', type: 'page_reference', required: false, description: null },
  ]);
  for (const [id, storeId] of [['t1', 's1'], ['t2', 's2']]) {
    insert('metaobject_definitions', { id, store_id: storeId, handle: 'dish', type: 'dish', name: 'Dish', fields, display_name_key: 'name' });
    insert('pages', { id: `p-${id}`, store_id: storeId, handle: `about-${id}`, title: 'About', status: 'draft', body: '' });
  }
  insert('metaobject_entries', { id: 'e1', store_id: 's1', definition_id: 't1', handle: 'pie', values: JSON.stringify({ name: 'Pie' }), status: 'draft', display_name: 'Pie' });

  const toolkit = { newId: randomUUID, slugify: slugifyHandle, disambiguate: disambiguateHandle, emit: async () => {}, recordTimeline: async () => {} };
  const labels = new SqlRecordLabels(executor, postgresDialect);
  metaobjects = new MetaobjectService(
    new SqlDefinitionRepository(executor, postgresDialect), new SqlEntryRepository(executor, postgresDialect), toolkit, async () => false, undefined,
    { records: (kind, ids) => labels.named(kind, ids) },
  );
  store = new SqlEntryImports(executor, postgresDialect);
  imports = new EntryImportService(
    store, metaobjects,
    new SqlEntryFileNames(executor, postgresDialect, { find: async () => new Map(), addressesOf: async () => new Map() }),
    openEntryFile,
    { now: () => new Date(), newId: randomUUID, slugify: slugifyHandle, timeZone: async () => 'UTC', taken: async () => new Map(), mayNow: async () => ({ write: true, publish: true, files: true, content: true }), clearOnce: (work) => work(), nameOf: async () => null },
  );
});
after(() => drop());

test('Postgres previews, imports and undoes a file', { skip }, () =>
  inStore('s1', async () => {
    const csv = 'handle,name,page\npie,Apple pie,about-t1\nstew,Stew,\nlost,Lost,about-t2\n';
    const seen = await settled((await imports.start('t1', { csv, fileName: 'a.csv' }, actor)).id);
    assert.deepEqual([seen.createdRows, seen.updatedRows, seen.failedRows], [1, 1, 1]);
    assert.equal(seen.problems[0].reason, 'entryImport.error.nameUnknown', 'the other store’s page has no name here');
    assert.deepEqual(values(), { pie: { name: 'Pie' } });

    await imports.confirm(seen.id, seen.version, actor);
    assert.equal((await settled(seen.id)).state, 'done');
    assert.deepEqual(values(), { pie: { name: 'Apple pie', page: 'p-t1' }, stew: { name: 'Stew' } });
    const page = await metaobjects.listEntries('t1', { savedViewId: null, text: '', filters: [], sort: null, columns: [], cursor: null, before: null, limit: 10, selectedId: null, dialog: null });
    assert.match((await imports.export(page, true, {})).csv, /"pie","draft","","","Apple pie","about-t1"/);

    await imports.undo(seen.id, actor);
    assert.equal((await settled(seen.id)).state, 'undone');
    assert.deepEqual(values(), { pie: { name: 'Pie' } });
  }));

test('Postgres takes up an import whose process ended between a plan and its save, and after it', { skip }, () =>
  inStore('s1', async () => {
    const csv = 'handle,name\none,One\ntwo,Two\nthree,Three';
    const seen = await settled((await imports.start('t1', { csv, fileName: 'b.csv' }, actor)).id);
    // As a process leaves it that died in the middle: row 2 saved and not settled, row 3 planned only.
    const saved = await metaobjects.createEntry({ definitionId: 't1', handle: 'one', values: { name: 'One' } }, actor);
    const planned = (row, entryId) => store.plan(seen.id, { row, entryId, action: 'created', entryVersion: 0 }, null);
    await planned(2, saved.id);
    await planned(3, randomUUID());
    psql(`UPDATE content_imports SET state = 'running', created_rows = 0, last_row = 0, updated_at = now() - interval '10 minutes' WHERE id = '${seen.id}'`);
    assert.equal(await inStore('s2', () => imports.resume()), 0);
    assert.equal(await imports.resume(), 1);
    const done = await settled(seen.id);
    assert.deepEqual([done.state, done.createdRows, done.failedRows], ['done', 3, 0]);
    assert.deepEqual(Object.keys(values()).sort(), ['one', 'pie', 'three', 'two']);
    await imports.undo(seen.id, actor);
    await settled(seen.id);
    assert.deepEqual(Object.keys(values()), ['pie']);
  }));

test('Postgres keeps one store’s imports from the other', { skip }, async () => {
  const [mine] = await inStore('s1', () => imports.recent('t1'));
  await inStore('s2', async () => {
    await assert.rejects(imports.get(mine.id), { status: 404 });
    await assert.rejects(imports.undo(mine.id, actor), { status: 404 });
    assert.deepEqual(await imports.recent('t2'), []);
    assert.equal(await store.sourceOf(mine.id), null);
    assert.deepEqual(await store.rows(mine.id), []);
  });
});
