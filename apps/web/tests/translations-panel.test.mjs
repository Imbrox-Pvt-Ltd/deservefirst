/**
 * Web · tests/translations-panel.test.mjs
 * Translating a post, a page or a policy: the right box for each text, the
 * original beside it, nobody's work written over, and nothing typed lost with
 * the tab.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { act, all, element, mount, one, source, text } from './mount.mjs';

const { TranslationsEditorPanel } = source('components/TranslationsEditorPanel.tsx');
const { DraftOffersPlace, DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');

const SOURCE = { title: 'Bread', excerpt: 'One.\nTwo.', body: '<p>Flour.</p><p>Water.</p>' };
const KINDS = { excerpt: 'lines', body: 'rich' };

/** What is stored, and an API that compares revisions. */
function post(stored = {}) {
  const words = { title: '', excerpt: '', body: '', ...stored };
  const german = { title: '', excerpt: '', body: '' };
  const wordsIn = (locale) => (locale === 'de' ? german : words);
  const read = (locale = 'fr') => ({
    locales: ['en', 'fr', 'de'], translatable: ['fr', 'de'], locale,
    entries: Object.keys(SOURCE).map((field) => ({
      field, source: SOURCE[field], value: wordsIn(locale)[field], outdated: false, revision: `r:${wordsIn(locale)[field]}`,
    })),
  });
  const calls = [];
  const state = { words, german, calls, refusal: null, before: null };
  const props = {
    translations: read(),
    kindOf: (field) => KINDS[field] ?? 'line',
    labelFor: (field) => field.toUpperCase(),
    read: async (locale) => { await state.before?.(); return { ok: true, data: read(locale) }; },
    keep: 'post:p1',
    save: async (locale, values, revisions) => {
      calls.push({ values, revisions });
      await state.before?.();
      if (state.refusal) return state.refusal;
      const moved = Object.keys(values).some((field) => revisions[field] !== `r:${wordsIn(locale)[field]}`);
      if (moved) return { ok: false, conflict: true };
      Object.assign(wordsIn(locale), values);
      return { ok: true, data: read(locale) };
    },
  };
  const open = async (person = 'ann', more = {}, above = null) => {
    leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person, store: 's1' }, above,
      element(TranslationsEditorPanel, { ...props, translations: read(), ...more }))));
    await act(() => {});
  };
  return { state, open };
}
let leave = null;
let here;
beforeEach(() => { here = device(); });
afterEach(async () => { await leave?.(); leave = null; });
const crash = async () => {
  await here.crash(leave);
  leave = null;
};
const drafts = () => here.drafts();
/** Does `then` after `start` has asked the server, and before it has answered. */
const meanwhile = async (state, start, then) => {
  let answer;
  state.before = () => new Promise((done) => { answer = done; });
  await act(() => { start(); });
  await then();
  state.before = null;
  await act(async () => { answer(); await new Promise((done) => setTimeout(done, 5)); });
};
const offers = () => all('Banner').map(({ title }) => title);
const choose = (locale) => act(() => one('TranslationsPanel').onLocaleChange(locale));
const entry = (field) => one('TranslationsPanel').entries.find((each) => each.field === field);
/** The panel is a stand-in here, so what it was given to draw is asked directly. */
const type = (field, value) => act(() => (entry(field).input
  ? entry(field).input.props.onChange(value)
  : one('TranslationsPanel').onChange(field, value)));
const button = (words) => one('Button', (props) => props.children === words);
const press = (words) => act(() => button(words).onClick());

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

test('a tab that dies keeps the translation, and it goes back only when asked', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await crash();
  await open();
  assert.match(offers().join(), /unsaved\.device\.translation.*"language":"fr"/);
  assert.equal(entry('body').value, '');
  await press('unsaved.device.restore');
  assert.equal(entry('body').value, '<p>Farine.</p>');
  await press('product.translations.save');
  assert.equal(state.words.body, '<p>Farine.</p>');
  assert.deepEqual([drafts(), offers()], [0, []]);
});

test('on a long screen it is offered at the top, with the text of the form', async () => {
  const { open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await crash();
  await open('ann', {}, element('div', null, element(DraftOffersPlace), 'THE FORM'));
  assert.match(text(), /^unsaved\.device\.body.*THE FORM/);
});

test('each language is kept by itself, and one that is not shown is named', async () => {
  const { open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await choose('de');
  assert.equal(entry('body').value, '');
  await type('title', 'Brot');
  await crash();
  assert.equal(drafts(), 2);
  await open();
  assert.match(offers().join(), /"language":"fr".*unsaved\.device\.languages/);
  await press('unsaved.device.restore');
  await press('de');
  assert.match(offers().join(), /"language":"de"/);
  await press('unsaved.device.restore');
  assert.equal(entry('title').value, 'Brot');
  await choose('fr');
  assert.equal(entry('body').value, '<p>Farine.</p>');
});

test('a letter typed while the next language is being read is not lost', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Fari</p>');
  await meanwhile(state, () => one('TranslationsPanel').onLocaleChange('de'), () => type('body', '<p>Farine</p>'));
  assert.equal(entry('body').value, '');
  await choose('fr');
  assert.equal(entry('body').value, '<p>Farine</p>');
});

test('a key pressed as the next language arrives stays in the language it was typed in', async () => {
  const { state, open } = post();
  await open();
  state.german.body = '<p>Mehl</p>';
  await type('title', 'Pain');
  await type('body', '<p>Fari</p>');
  // The editor and the line on the screen, still the French ones when the German is there.
  const french = entry('body').input.props.onChange;
  const line = one('TranslationsPanel').onChange;
  await act(async () => {
    one('TranslationsPanel').onLocaleChange('de');
    await new Promise((done) => setTimeout(done, 5));
    french('<p>Farine</p>');
    line('title', 'Pains');
  });
  assert.deepEqual([entry('title').value, entry('body').value], ['', '<p>Mehl</p>']);
  await press('product.translations.save');
  assert.equal(state.german.body, '<p>Mehl</p>');
  await choose('fr');
  assert.deepEqual([entry('title').value, entry('body').value], ['Pains', '<p>Farine</p>']);
});

test('a letter typed while it is being saved is not lost', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Fari</p>');
  await meanwhile(state, () => button('product.translations.save').onClick(), () => type('body', '<p>Farine</p>'));
  assert.equal(state.words.body, '<p>Fari</p>');
  assert.equal(entry('body').value, '<p>Farine</p>');
  await crash();
  assert.equal(drafts(), 1);
});

test('a text a colleague saved since is never covered: it is only offered to copy', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await crash();
  state.words.body = '<p>De la farine.</p>';
  await open();
  assert.match(text(), /unsaved\.device\.behind/);
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
  assert.equal(entry('body').value, '<p>De la farine.</p>');
});

test('a colleague who saves while another language is shown is not written over, and the rest is theirs', async () => {
  const { state, open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await choose('de');
  Object.assign(state.words, { title: 'Pain', body: '<p>De la farine.</p>' });
  await choose('fr');
  assert.equal(entry('title').value, 'Pain');
  assert.equal(entry('body').value, '<p>Farine.</p>');
  await press('product.translations.save');
  assert.match(text(), /translation\.stale/);
  assert.equal(state.words.body, '<p>De la farine.</p>');
  await press('translation.reload');
  assert.match(text(), /translation\.replaces.*BODY/);
});

test('nobody else at this computer is offered it, and a reader may only copy', async () => {
  const { open } = post();
  await open();
  await type('body', '<p>Farine.</p>');
  await crash();
  await open('ken');
  assert.deepEqual(offers(), []);
  await leave();
  await open('ann', { readOnly: true });
  assert.match(text(), /unsaved\.device\.locked/);
  assert.equal(all('Button', (props) => props.children === 'unsaved.device.restore').length, 0);
});

test('a full store costs the copy, never the typing', async () => {
  const { open } = post();
  await open();
  here.state.full = true;
  await type('body', '<p>Farine.</p>');
  await here.written();
  assert.equal(entry('body').value, '<p>Farine.</p>');
  assert.equal(drafts(), 0);
});
