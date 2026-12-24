/**
 * Web · tests/theme-editor-limit.test.mjs
 * The note over a page that shows less than its theme asks for names the limit
 * the page ran into, in both languages, and no other.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { FOLLOWED_REFERENCES } from '@deservefirst/contracts';

import { EN } from '../../../packages/ui/src/i18n/en.ts';
import { FR } from '../../../packages/ui/src/i18n/fr.ts';
import { act, element, mount, source, text, window } from './mount.mjs';

const { PreviewPane } = source('components/theme-editor/PreviewPane.tsx');
const NOTE = 'themes.editor.referencesCut';

let leave = async () => {};
afterEach(() => leave());

test('the note names each limit that was reached, with its own number', async () => {
  leave = await mount(element(PreviewPane, {
    preview: { url: 'https://shop.test/', needs: null, hidden: false }, createUrl: null, revision: 1,
    device: 'desktop', busy: false, selection: null, onPick: () => {},
  }));
  const loaded = (referencesCut) =>
    act(() => window.emit('message', { source: undefined, data: { source: 'theme-preview', type: 'ready', referencesCut } }));
  const named = () => Object.keys(FOLLOWED_REFERENCES).filter((limit) => text().includes(`${NOTE}.${limit} `));

  await loaded([]);
  assert.doesNotMatch(text(), /referencesCut/);
  for (const limit of Object.keys(FOLLOWED_REFERENCES)) {
    await loaded([limit]);
    assert.deepEqual(named(), [limit]);
    assert.ok(text().includes(JSON.stringify({ max: FOLLOWED_REFERENCES[limit].toLocaleString('fr-CA') })), text());
  }
  await loaded(['shown', 'perPage', 'constructor']);
  assert.deepEqual(named(), ['perPage', 'shown']);
  await loaded([]);
  assert.doesNotMatch(text(), /referencesCut/);
});

test('a page that was ready before the editor listened is asked again', async () => {
  const said = [];
  const inside = { postMessage: (message) => said.push(message) };
  const kind = Object.getPrototypeOf(document.createElement('iframe'));
  Object.defineProperty(kind, 'contentWindow', { configurable: true, get: () => inside });
  try {
    leave = await mount(element(PreviewPane, {
      preview: { url: 'https://shop.test/', needs: null, hidden: false }, createUrl: null, revision: 1,
      device: 'desktop', busy: false, selection: null, onPick: () => {},
    }));
    assert.deepEqual(said, [{ source: 'theme-editor', type: 'ask' }]);
    await act(() => window.emit('message', { source: inside, data: { source: 'theme-preview', type: 'ready', referencesCut: ['depth'] } }));
    assert.ok(text().includes(`${NOTE}.depth `));
  } finally {
    delete kind.contentWindow;
  }
});

test('every limit has its sentence in English and French', () => {
  for (const words of [EN, FR]) {
    for (const limit of Object.keys(FOLLOWED_REFERENCES)) assert.match(words[`${NOTE}.${limit}`] ?? '', /\{max\}/, limit);
  }
});
