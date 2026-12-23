/**
 * Web · tests/theme-editor-leaving.test.mjs
 * A theme setting changed a moment before leaving is sent, or asked about.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { act, api, asked, element, mount, source, window } from './mount.mjs';

const { useThemeDocuments } = source('components/theme-editor/use-theme-documents.ts');
const section = { id: 's1', type: 'intro', disabled: false, settings: { heading: 'Before' }, blocks: [] };
const opened = [{ path: 'templates/index.json', kind: 'template', sections: [section], version: 'v1', schemas: {} }];

let editor;
function Screen() {
  editor = useThemeDocuments('t1', opened, false);
  return null;
}
const type = (value) => act(() => editor.setSetting('templates/index.json', 's1', null, 'heading', value));
const sent = () => asked.filter((call) => call.method !== 'GET').map((call) => JSON.stringify(call.body));

test('the first keystroke makes the theme unsaved', async () => {
  api(() => ({ sections: [section], version: 'v2' }));
  const leave = await mount(element(Screen, {}));
  assert.equal(editor.dirty, false);
  await type('A');
  assert.equal(editor.dirty, true);
  assert.deepEqual(sent(), [], 'typing is not sent letter by letter');
  await leave();
});

test('closing the page at once sends the change and asks first', async () => {
  api(() => ({ sections: [section], version: 'v2' }));
  const leave = await mount(element(Screen, {}));
  assert.equal(window.emit('beforeunload').event.defaultPrevented, false, 'nothing to lose yet');
  await type('Just typed');
  let asks;
  await act(() => { asks = window.emit('beforeunload').event.defaultPrevented; });
  assert.equal(asks, true);
  assert.match(sent().join(), /Just typed/);
  await act(() => editor.settle());
  assert.equal(window.emit('beforeunload').event.defaultPrevented, false, 'it is on the server now');
  await leave();
});

test('moving to another screen at once sends the change', async () => {
  api(() => ({ sections: [section], version: 'v2' }));
  const leave = await mount(element(Screen, {}));
  await type('On my way out');
  await leave();
  await new Promise((done) => setTimeout(done, 20));
  assert.match(sent().join(), /On my way out/);
});

test('until a change is on the server the editor says so', async () => {
  api(() => ({ sections: [section], version: 'v2' }));
  const leave = await mount(element(Screen, {}));
  assert.equal(editor.unsent, false);
  await type('Typed');
  assert.equal(editor.unsent, true, 'waiting for the pause');
  let safe;
  await act(async () => { safe = await editor.settle(); });
  assert.equal(safe, true);
  assert.equal(editor.unsent, false);
  assert.match(sent().join(), /Typed/);
  await leave();
});

test('the editor asks the shell to wait for it', async () => {
  const { readFileSync } = await import('node:fs');
  const screen = readFileSync(new URL('../components/theme-editor/ThemeEditor.tsx', import.meta.url), 'utf8');
  assert.match(screen, /useUnsavedChanges\([^;]*editor\.unsent[^;]*settle: editor\.settle/);
});

test('a field connected, or a record picked, a moment before leaving is sent whole', async () => {
  api(() => ({ sections: [section], version: 'v2' }));
  const leave = await mount(element(Screen, {}));
  await act(() => {
    editor.setSetting('templates/index.json', 's1', null, 'heading:fixed', 'Before');
    editor.setSetting('templates/index.json', 's1', null, 'heading', '{{ metaobject.title.value }}');
    editor.setSetting('templates/index.json', 's1', null, 'dish', 'apple-pie');
  });
  await leave();
  await new Promise((done) => setTimeout(done, 20));
  assert.deepEqual(asked.filter(({ method }) => method !== 'GET').map(({ body }) => body.action.settings), [
    { 'heading:fixed': 'Before', heading: '{{ metaobject.title.value }}', dish: 'apple-pie' },
  ]);
});
