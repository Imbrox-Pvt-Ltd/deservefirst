/**
 * apps/api · tests/views-and-folders-postgres.test.mjs
 * Saved views and folders on the other database: the same answers from the same
 * code. Over HTTP they are proved on MySQL, by the suites named after them.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';

import { SqlListViews } from '../dist/core/list-views/index.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { FileService, FolderService } from '../dist/modules/files/application/index.js';
import { SqlFileRepository, SqlFolderRepository } from '../dist/modules/files/infrastructure/index.js';
import { postgresSchema } from './own-postgres.mjs';

const { skip, executor, insert, create, drop } = postgresSchema('views_and_folders', ['list_views', 'files', 'file_folders']);
const right = { canPublish: true };
const foldersOf = (store) => {
  const files = new FileService(store, new SqlFileRepository(executor, store, postgresDialect), { delete: async () => {} }, (_store, key) => `/${key}`);
  return new FolderService(files, new SqlFolderRepository(executor, store, postgresDialect));
};

before(() => {
  if (skip) return;
  create();
  for (const id of ['f1', 'f2']) {
    insert('files', { id, store_id: 'one', handle: id, name: `${id}.png`, alt: '', storage_key: `files/${id}.png`, mime_type: 'image/png', size_bytes: 1, status: 'ready', version: 1 });
  }
});
after(drop);

test('a view is kept in its parts, once by name, for one person in one store', { skip }, async () => {
  const views = new SqlListViews(executor, postgresDialect);
  const mine = { userId: 'ada', list: 'pages' };
  const content = { text: "it's", filters: [{ field: 'status', operator: ':', value: 'draft' }], sort: null };
  const inStore = (storeId, work) => withRequestContext(jobContext(storeId), work);
  const made = await inStore('one', () => views.insert(mine, 'Drafts', content));
  assert.deepEqual(await inStore('one', () => views.all(mine)), [{ id: made.id, name: 'Drafts', version: 1, ...content }]);
  await assert.rejects(inStore('one', () => views.insert(mine, 'DRAFTS', content)));
  assert.deepEqual(await inStore('two', () => views.all(mine)), []);
  assert.equal(await inStore('one', () => views.find({ ...mine, userId: 'eve' }, made.id)), null);
  assert.equal(await inStore('one', () => views.change(mine, { ...made, name: 'Mine' }, 2)), false);
  assert.equal(await inStore('one', () => views.change(mine, { ...made, name: 'Mine' }, 1)), true);
  assert.equal(await inStore('two', () => views.remove(mine, made.id)), false);
  assert.equal(await inStore('one', () => views.remove(mine, made.id)), true);
});

test('files are counted, moved and deleted by the folder they are in', { skip }, async () => {
  const folders = foldersOf('one');
  const top = await folders.create('Top', null);
  const inner = await folders.create('Inner', top.id);
  await folders.move({ fileIds: ['f1'], folderIds: [], to: inner.id });
  const page = await folders.open(inner.id, {});
  assert.deepEqual([page.items.map(({ id }) => id), page.path.map(({ name }) => name)], [['f1'], ['Top', 'Inner']]);
  assert.deepEqual((await folders.open(null, {})).items.map(({ id }) => id), ['f2']);
  // What a picker takes limits the files and leaves the folders; a filter is a search, and hides them.
  const shown = async (query) => { const { items, folders: at } = await folders.open(null, query); return [items.length, at.map(({ name }) => name)]; };
  assert.deepEqual([await shown({ only: 'image' }), await shown({ only: 'document' }), await shown({ kind: 'image' })], [[1, ['Top']], [0, ['Top']], [2, []]]);
  assert.deepEqual((await folders.all()).map(({ name, files, folders: below }) => [name, files, below]), [['Inner', 1, 0], ['Top', 0, 1]]);
  assert.deepEqual(await foldersOf('two').all(), []);
  await assert.rejects(folders.move({ fileIds: [], folderIds: [top.id], to: inner.id }), { reason: 'files.folder.error.inside' });
  await assert.rejects(folders.remove(top.id, { files: 0, folders: 1 }, right), { reason: 'files.folder.error.changed' });
  assert.deepEqual(await folders.remove(top.id, { files: 1, folders: 1 }, right), { files: 1, folders: 1 });
  assert.deepEqual((await folders.open(null, {})).items.map(({ id }) => id), ['f2']);
});
