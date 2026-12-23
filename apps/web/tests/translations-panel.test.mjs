/**
 * Web · tests/translations-panel.test.mjs
 * Translating a post, a page or a policy: the right box for each text, the
 * original beside it, and nobody's work written over.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, element, mount, one, source, text } from './mount.mjs';

const { TranslationsEditorPanel } = source('components/TranslationsEditorPanel.tsx');

const SOURCE = { title: 'Bread', excerpt: 'One.\nTwo.', body: '<p>Flour.</p><p>Water.</p>' };
const KINDS = { excerpt: 'lines', body: 'rich' };

/** What is stored, and an API that compares revisions. */
function post(stored = {}) {
  const words = { title: '', excerpt: '', body: '', ...stored };
  const read = (locale = 'fr') => ({
    locales: ['en', 'fr', 'de'], translatable: ['fr', 'de'], locale,
    entries: Object.keys(SOURCE).map((field) => ({
      field, source: SOURCE[field], value: locale === 'fr' ? words[field] : '', outdated: false, revision: `r:${words[field]}`,
    })),
  });
  const calls = [];
  const state = { words, calls, refusal: null };
  const props = {
    translations: read(),
    kindOf: (field) => KINDS[field] ?? 'line',
    labelFor: (field) => field.toUpperCase(),
    read: async (locale) => ({ ok: true, data: read(locale) }),
    save: async (_locale, values, revisions) => {
      calls.push({ values, revisions });
      if (state.refusal) return state.refusal;
      const moved = Object.keys(values).some((field) => revisions[field] !== `r:${words[field]}`);
      if (moved) return { ok: false, conflict: true };
      Object.assign(words, values);
      return { ok: true, data: read() };
    },
  };
  return { state, open: async () => { leave = await mount(element(TranslationsEditorPanel, props)); } };
}
let leave = null;
afterEach(async () => { await leave?.(); leave = null; });
const entry = (field) => one('TranslationsPanel').entries.find((each) => each.field === field);
/** The panel is a stand-in here, so what it was given to draw is asked directly. */
const type = (field, value) => act(() => entry(field).input.props.onChange(value));
const press = (words) => act(() => one('Button', (props) => props.children === words).onClick());

test('a body gets the editor and its formatted original, long text a box, a title one line', async () => {
  await post().open();
  assert.equal(entry('title').input, undefined);
  assert.equal(entry('excerpt').input.props.multiline, 4);
  assert.equal(entry('excerpt').rich, false);
  assert.equal(entry('body').rich, true);
  assert.equal(entry('body').source, SOURCE.body);
  assert.equal(typeof entry('body').input.props.renderImagePicker, 'function');
  assert.equal(entry('body').input.key, 'fr');
});

test('a text somebody else changed is not written over, and the typing stays', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  state.words.title = 'Pain';
  await press('product.translations.save');
  assert.match(text(), /translation\.stale/);
  assert.equal(state.words.title, 'Pain');
  await press('translation.reload');
  assert.equal(entry('title').value, 'Pain');
  assert.equal(entry('body').value, '<p>Farine.</p>');
  await press('product.translations.save');
  assert.deepEqual(state.words, { title: 'Pain', excerpt: '', body: '<p>Farine.</p>' });
  assert.deepEqual(state.calls.at(-1).revisions, { title: 'r:Pain', excerpt: 'r:', body: 'r:' });
});

test('a text that is too long is named, and stays', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  for (const field of ['body', 'values.body']) {
    state.refusal = { ok: false, reason: 'error.textTooLong', params: { over: 5, max: 1024 }, field };
    await press('product.translations.save');
    assert.match(text(), /translation\.refused.*BODY.*error\.textTooLong/);
    assert.equal(all('Button', (props) => props.children === 'translation.reload').length, 0);
    assert.equal(entry('body').value, '<p>Farine.</p>');
  }
});
