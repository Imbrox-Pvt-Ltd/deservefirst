/**
 * Web · tests/theme-editor-held.test.mjs
 * What somebody types into a theme setting is never replaced by the older text,
 * whatever the server says to it.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { ACTION_TEXT_MAX_BYTES } from '@deservefirst/contracts';

import { act, all, api, asked, element, mount, refuse, source, window } from './mount.mjs';

const { useThemeDocuments } = source('components/theme-editor/use-theme-documents.ts');
const { SettingsPanel } = source('components/theme-editor/SettingsPanel.tsx');
const PATH = 'templates/index.json';
const schemas = { intro: { name: 'Intro', settings: ['heading', 'text'].map((id) => ({ id, type: 'textarea', label: id })) } };
const sections = (settings) => [{ id: 's1', type: 'intro', disabled: false, settings, blocks: [] }];
const opened = [{ path: PATH, kind: 'template', sections: sections({ heading: 'Before', text: 'Before' }), version: 1, schemas, addable: [], name: '' }];

let editor;
let leave = async () => {};
afterEach(() => leave());
function Screen() {
  editor = useThemeDocuments('t1', opened, false);
  return element(SettingsPanel, {
    document: editor.documents[PATH], held: editor.held, selection: { path: PATH, sectionId: 's1', blockId: null },
    onChange: (id, value) => editor.setSetting(PATH, 's1', null, id, value),
  });
}
const type = (id, value) => act(() => all('TextField', (props) => props.label === id)[0].onChange(value));
const field = (id) => all('TextField', (props) => props.label === id)[0].value;
const said = () => all('Text', (props) => props.tone === 'critical').map((props) => props.children).join(' ');
const edits = () => asked.filter((call) => call.path.endsWith('/editor/edit')).map((call) => call.body.action);
const save = async () => {
  let done;
  await act(async () => { done = await editor.save(); });
  return done;
};
/** A server that keeps what it takes, and refuses what `judge` throws for. */
const server = (judge = () => {}) => {
  let stored = { heading: 'Before', text: 'Before' };
  let version = 1;
  api(({ path, body }) => {
    if (path.endsWith('/editor/save')) return { documentVersion: (version += 1) };
    if (!path.endsWith('/editor/edit')) return null;
    judge(body.action);
    if (body.action.kind === 'update_settings') stored = { ...stored, ...body.action.settings };
    return { sections: sections(stored), version: (version += 1), schemas };
  });
};
const long = '漢'.repeat(ACTION_TEXT_MAX_BYTES / 3 + 100);

test('a text over the limit stays, says so at once, and is not sent; the rest is', async () => {
  server();
  leave = await mount(element(Screen, {}));
  await type('text', long);
  assert.equal(field('text'), long);
  assert.match(said(), /error\.textTooLong .*"max":400/);
  await type('heading', 'After');
  await act(() => editor.settle());
  assert.deepEqual(edits(), [{ kind: 'update_settings', sectionId: 's1', settings: { heading: 'After' } }]);

  // Anything the server draws again leaves it there.
  await act(() => editor.edit(PATH, { kind: 'toggle_section', sectionId: 's1', disabled: false }));
  assert.equal(field('text'), long);
  assert.equal(field('heading'), 'After');

  assert.equal(await save(), false);
  assert.equal(editor.failure.code, 'held');
  assert.equal(asked.some((call) => call.path.endsWith('/editor/save')), false, 'nothing went live without it');

  await type('text', 'Shorter');
  assert.equal(said(), '');
  assert.equal(await save(), true);
  assert.equal(field('text'), 'Shorter');
  assert.equal(editor.held.length, 0);
});

test('a setting the server refuses stays, with the reason, and does not hold back another', async () => {
  server((action) => {
    if (action.settings?.text === 'bad') throw refuse(422, { code: 'validation_failed', detail: 'Not like that.' });
  });
  leave = await mount(element(Screen, {}));
  await type('text', 'bad');
  await type('heading', 'After');
  await act(() => editor.settle());
  assert.equal(field('text'), 'bad');
  assert.match(said(), /Not like that/);
  assert.equal(await save(), false);
  assert.deepEqual(editor.held.map((entry) => entry.settingId), ['text']);
  assert.equal(field('text'), 'bad');
});

test('typed while the server was away: it stays, and Save sends it', async () => {
  let away = true;
  server(() => { if (away) throw new TypeError('Failed to fetch'); });
  leave = await mount(element(Screen, {}));
  await type('text', 'Typed offline');
  await act(() => editor.settle());
  assert.equal(field('text'), 'Typed offline');
  assert.match(said(), /themes\.error\.unreachable/);
  away = false;
  assert.equal(await save(), true);
  assert.equal(field('text'), 'Typed offline');
  assert.equal(said(), '');
});

test('somebody else’s change stops the editor and not the text', async () => {
  server(() => { throw refuse(409, { code: 'conflict', detail: 'Changed.' }); });
  leave = await mount(element(Screen, {}));
  await type('text', 'Mine');
  await act(() => editor.settle());
  assert.equal(editor.conflict, true);
  assert.equal(field('text'), 'Mine');
  await type('text', 'Mine, longer');
  assert.equal(field('text'), 'Mine, longer');
  assert.equal(edits().length, 1, 'nothing more is sent');
});

test('an undo is not a way to lose it either', async () => {
  server();
  leave = await mount(element(Screen, {}));
  await type('heading', 'After');
  await act(() => editor.settle());
  await type('text', long);
  await act(() => editor.undo());
  await act(() => editor.settle());
  assert.equal(edits().at(-1).kind, 'restore');
  assert.equal(field('text'), long);
});

test('a setting connected to a field while the server was away is sent with its fixed value', async () => {
  let away = true;
  server(() => { if (away) throw new TypeError('fetch failed'); });
  leave = await mount(element(Screen, {}));
  await act(() => {
    editor.setSetting(PATH, 's1', null, 'heading:fixed', 'Before');
    editor.setSetting(PATH, 's1', null, 'heading', '{{ metaobject.title.value }}');
  });
  await type('text', 'Words');
  await act(() => editor.settle());
  assert.equal(editor.held.length, 3);
  away = false;
  asked.length = 0;
  assert.equal(await save(), true);
  // The server lets go of a fixed value that comes without its field.
  assert.deepEqual(edits().map(({ settings }) => settings), [
    { 'heading:fixed': 'Before', heading: '{{ metaobject.title.value }}' }, { text: 'Words' },
  ]);
});
