/**
 * Web · tests/theme-broken.test.mjs
 * A theme with a broken file: asked about before it is published, named by file
 * and line, and said in the editor in the reader's language.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, refuse, source, text, window, toasts } from './mount.mjs';

const { ThemeLibrary } = source('components/ThemeLibrary.tsx');
const { PreviewPane } = source('components/theme-editor/PreviewPane.tsx');
const { problemText } = source('lib/theme-messages.ts');

let leaving = async () => {};
afterEach(() => leaving());

const BROKEN = {
  detail: '{% if x %} is never closed', pointer: 'sections/hero.liquid:2', reason: 'themes.problem.notClosed', params: { tag: '{% if x %}' },
};
const NAMED = /themes\.problem\.at \{"file":"sections\/hero\.liquid","line":"2","what":"themes\.problem\.notClosed/;

test('publishing a theme with a broken file names it and asks again', async () => {
  api(({ path, body }) => {
    if (path.includes('/publish') && !body.acceptErrors) {
      throw refuse(422, { code: 'validation_failed', reason: 'themes.error.hasErrors' });
    }
    return { published: true };
  });
  // The envelope's first error sums up and the rest name the files.
  const answer = globalThis.fetch;
  globalThis.fetch = async (...call) => {
    const response = await answer(...call);
    const body = await response.json();
    if (body.errors[0]?.reason === 'themes.error.hasErrors') body.errors.push(BROKEN);
    return Response.json(body, { status: response.status });
  };
  leaving = await mount(element(ThemeLibrary, { handle: 'shop', themes: [{ id: 'n', name: 'New', role: 'unpublished', versionRef: 'v' }] }));
  await act(() => one('Button', ({ children }) => children === 'themes.publish').onClick());
  const dialog = () => one('Modal', ({ open }) => open === true);
  await act(() => dialog().primaryAction.onAction());
  assert.match(text(), NAMED);
  assert.equal(dialog().primaryAction.content, 'themes.publishAnyway');
  assert.equal(asked.filter(({ path }) => path.includes('/publish')).length, 1, 'nothing is published by the question');
  await act(() => dialog().primaryAction.onAction());
  assert.deepEqual(asked.filter(({ path }) => path.includes('/publish')).at(-1).body, { themeId: 'n', acceptErrors: true });
  assert.match(toasts.at(-1), /themes\.library\.published/);
});

test('the note after an upload says that the theme works only when nothing in it is missing', async () => {
  const note = { file: 'a.liquid', line: 1, message: 'An advisory note' };
  const tag = { file: 'sections/hero.liquid', line: 3, message: 'x', key: 'themes.problem.unknownTag', params: { tag: 'twinkle' } };
  const inside = (node) => [node, ...node.childNodes.flatMap(inside)];
  const kept = globalThis.XMLHttpRequest;
  for (const [warnings, told, untold] of [
    [[note], /themes\.upload\.warnings \{"count":1\}/, /otherNotes/],
    [[tag, note], /unknownTag[\s\S]*themes\.upload\.otherNotes \{"count":1\}/, /themes\.upload\.warnings/],
    [[tag], /unknownTag/, /themes\.upload\.(warnings|otherNotes)/],
  ]) {
    globalThis.XMLHttpRequest = class {
      upload = {};
      open() {}
      setRequestHeader() {}
      send() {
        this.responseText = JSON.stringify({ data: { name: 'New', fileCount: 4, warnings }, errors: [], meta: {} });
        this.onload();
      }
    };
    const leave = await mount(element(ThemeLibrary, { handle: 'shop', themes: [] }));
    const input = inside(window.document.body).find(({ nodeName }) => nodeName === 'INPUT');
    const props = input[Object.keys(input).find((key) => key.startsWith('__reactProps'))];
    await act(() => props.onChange({ target: { files: [{ size: 10 }] } }));
    assert.match(text(), told);
    assert.doesNotMatch(text(), untold);
    await leave();
  }
  globalThis.XMLHttpRequest = kept;
});

test('the preview says which parts are broken, above the page and in their place', async () => {
  const posted = [];
  const frame = { postMessage: (message, origin) => void posted.push([message, origin]) };
  // The page is already there when the editor begins to listen.
  const drawn = window.document.createElement('iframe').constructor.prototype;
  drawn.contentWindow = frame;
  leaving = await mount(element(PreviewPane, {
    preview: { url: 'http://shop.test/?x', needs: null, previewable: true }, createUrl: null, revision: 1, device: 'desktop', busy: false, selection: null, onPick() {},
  }));
  assert.deepEqual(posted, [[{ source: 'theme-editor', type: 'ask' }, 'http://shop.test']]);
  const { reason, pointer, params } = BROKEN;
  const problems = [{ file: pointer.split(':')[0], line: 2, reason: BROKEN.detail, key: reason, params }];
  await act(() => window.emit('message', { source: {}, data: { source: 'theme-preview', type: 'ready', problems } }));
  assert.equal(all('Banner').length, 0, 'another window is not believed');
  await act(() => window.emit('message', { source: frame, data: { source: 'theme-preview', type: 'ready', problems } }));
  assert.equal(one('Banner').title, 'themes.editor.partsBroken');
  assert.match(text(), NAMED);
  const told = posted.find(([message]) => message.notices);
  assert.equal(told[1], 'http://shop.test');
  assert.match(told[0].notices[0], /^themes\.editor\.partBroken .*notClosed/);
  await act(() => window.emit('message', { source: frame, data: { source: 'theme-preview', type: 'ready', problems: [] } }));
  assert.equal(all('Banner').length, 0);
  delete drawn.contentWindow;
});

test('a problem without words of its own keeps the server’s, and one about a field keeps its name', () => {
  const t = (key) => key;
  assert.equal(problemText(t, { detail: 'Not a theme file.', pointer: 'x/y.php' }), 'x/y.php: Not a theme file.');
  assert.equal(problemText(t, { detail: 'Said so.', reason: 'no.such.key' }), 'Said so.');
});
