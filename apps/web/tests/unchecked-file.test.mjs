/**
 * Web · tests/unchecked-file.test.mjs
 * Whoever uploads a file that could not be read to its end learns that it may
 * still say where it was taken: at the upload, and later on the file's page.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, element, mount, source } from './mount.mjs';

const { UploadList } = source('components/FileParts.tsx');
const { FileDetails } = source('components/FileDetails.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const warnings = () => all('Banner').filter(({ tone }) => tone === 'warning').map(({ title }) => title);

let unmount = async () => {};
afterEach(() => unmount());

test('the upload list names each such file, and says nothing about the others', async () => {
  const upload = (key, name, unchecked) => ({ key, file: { name }, state: 'done', progress: 1, unchecked });
  const list = (...uploads) => element(UploadList, { uploads, onRetry() {}, onClear() {}, busy: false });
  unmount = await mount(list(upload(1, 'a.jpg', false), upload(2, 'b.mp4', true)));
  assert.deepEqual(warnings(), ['files.unchecked.uploads {"names":"b.mp4"}']);
  await unmount();
  unmount = await mount(list(upload(1, 'a.jpg', false)));
  assert.deepEqual(warnings(), []);
});

for (const unchecked of [true, false]) {
  test(`the page of a file that was ${unchecked ? 'not ' : ''}read to its end`, async () => {
    api(({ path }) => (path.startsWith('/files/files/f1') ? {
      id: 'f1', name: 'b.mp4', alt: '', mimeType: 'video/mp4', sizeBytes: 9, storageKey: 'files/f1-b.mp4', width: null, height: null,
      status: 'ready', createdAt: '2026-01-01T00:00:00Z', version: 1, contentVersion: 'x', unchecked, focalPoint: null,
      url: 'http://x/files/s/files/f1-b.mp4', usedIn: [], locked: false,
    } : { storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions: ['files.write'] }));
    unmount = await mount(element(UnsavedGuardProvider, null, element(FileDetails, {
      handle: 'shop', id: 'f1', locale: 'en', canManage: true, onClose() {}, onChanged() {}, onDelete() {},
      limits: { maxBytes: 1e6, maxVideoBytes: 1e6, types: [], resizesImages: true, usedBytes: 0, quotaBytes: null },
    })));
    await act(() => new Promise((done) => setTimeout(done, 20)));
    assert.equal(all('Modal')[0].title, 'b.mp4');
    assert.deepEqual(warnings(), unchecked ? ['files.unchecked.title'] : []);
  });
}
