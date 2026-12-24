/**
 * Web · tests/file-folders.test.mjs
 * The folders of the library: an address keeps the open one, a folder is no
 * destination for itself, and deleting asks again when the contents changed.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, all, api, asked, element, mount, one, refuse, source, text } from './mount.mjs';

const { apiSearchOf, searchOf, viewFrom } = source('lib/media.ts');
const { DeleteFolder, MoveFiles } = source('components/FileFolders.tsx');

const SESSION = { user: { id: 'u' }, storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions: ['files.write'] };
const folder = (id, parentId = null) => ({ id, name: id, parentId, files: 1, folders: 0, createdAt: '', updatedAt: '', version: 1 });
const primary = () => one('Modal', (props) => props.open).primaryAction;

test('the open folder is in the address, and the library itself is asked for by name', () => {
  assert.equal(searchOf(viewFrom({ folder: 'f1' })), 'folder=f1');
  assert.match(apiSearchOf(viewFrom({ folder: 'f1' })), /^folder=f1&/);
  assert.match(apiSearchOf(viewFrom({})), /^folder=root&/);
  assert.equal(viewFrom({ folder: '../x?y' }).folder, '');
});

test('a folder is not offered itself, nor one of its own, and a new one can be made on the way', async () => {
  api(({ path }) => (path.startsWith('/files/folders') ? [folder('a'), folder('b', 'a'), folder('c')] : SESSION));
  let done = 0;
  const leave = await mount(element(MoveFiles, { handle: 'shop', fileIds: ['x'], folderIds: ['a'], from: null, onClose: () => {}, onDone: () => { done += 1; } }));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  assert.match(text(), /c/);
  assert.doesNotMatch(text().replace('files.folder.destination', ''), /files\.titlea|b$/);
  assert.equal(primary().disabled, true, 'nothing is chosen');
  await act(() => all('Button', (props) => props.children === 'files.folder.new')[0].onClick());
  await act(() => one('TextField').onChange(' Summer '));
  await act(() => primary().onAction());
  assert.deepEqual(asked.at(-1).body, { fileIds: ['x'], folderIds: ['a'], to: null, newFolder: 'Summer' });
  assert.equal(done, 1);
  await leave();
});

test('a folder that changed since the question is counted again, and nothing is deleted unseen', async () => {
  let files = 2;
  api(({ method, path }) => {
    if (method === 'DELETE') throw refuse(409, { code: 'conflict', reason: 'files.folder.error.changed' });
    return path.endsWith('/contents') ? { files, folders: 0, used: [], usedCount: 0, locked: false } : SESSION;
  });
  const leave = await mount(element(DeleteFolder, { handle: 'shop', folder: folder('a'), onClose: () => {}, onDone: () => assert.fail('not deleted') }));
  const settle = () => act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  await settle();
  assert.match(text(), /holds\.files: 2/);
  files = 3;
  await act(() => primary().onAction());
  await settle();
  assert.match(asked.find(({ method }) => method === 'DELETE').path, /files=2&folders=0/);
  assert.match(text(), /files\.folder\.error\.changed.*holds\.files: 3/);
  await leave();
});
