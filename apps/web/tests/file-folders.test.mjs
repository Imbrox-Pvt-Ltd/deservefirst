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
const { FilePicker } = source('components/FilePicker.tsx');
const { useUploads } = source('components/use-uploads.ts');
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
  assert.match(text(), /error\.code\.conflict.*holds\.files: 3/);
  await leave();
});

test('a picker of pictures still shows the folders, and a new file goes into the open one', async () => {
  const page = { items: [], total: 0, page: 1, pageSize: 24, folders: [folder('a')], path: [] };
  const limits = { usedBytes: 0, quotaBytes: null, maxBytes: 9, maxVideoBytes: 9, types: [], storeIsPrivate: false };
  api(({ path }) => (path.startsWith('/files/library') ? page : path.startsWith('/files/limits') ? limits : path.startsWith('/auth') ? SESSION : []));
  const leave = await mount(element(FilePicker, { open: true, accept: 'image/*', onClose: () => {}, onSelect: () => {} }));
  await act(() => new Promise((resolve) => setTimeout(resolve, 20)));
  const { searchParams } = new URL(asked.find(({ path }) => path.startsWith('/files/library')).path, 'http://x');
  assert.deepEqual([searchParams.get('only'), searchParams.get('kind')], ['image', null]);
  assert.match(text(), /a/);
  await leave();

  let queue;
  const Uploader = () => { queue = useUploads({ handle: 'shop', limits, folder: 'a', onUploaded: () => {} }); return null; };
  const close = await mount(element(Uploader, {}));
  const sentTo = [];
  globalThis.XMLHttpRequest = class { upload = {}; open(_method, path) { sentTo.push(path); } setRequestHeader() {} send() {} abort() {} addEventListener() {} };
  await act(() => queue.add([new File(['1'], 'one.png', { type: 'image/png' })]));
  assert.match(sentTo[0], /[?&]folder=a(&|$)/);
  await close();
  delete globalThis.XMLHttpRequest;
});
