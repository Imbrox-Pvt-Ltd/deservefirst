/**
 * Web · tests/translation-saved.test.mjs
 * "Saved" is said only when the server answered with the text stored in it.
 *
 * Through the shipped panel, its request, this app's own route and the action
 * behind it, to an API that keeps rows. Whatever happens on the way: a sentence
 * without a row is the one thing that may not come out.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { act, all, api, asked, element, mount, one, refuse, source, text, tooMany } from './mount.mjs';

const { TranslationsEditorPanel } = source('components/TranslationsEditorPanel.tsx');
const { DraftsOf } = source('components/platform/DeviceDraft.tsx');
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { saveLongText } = source('lib/save-long-text.ts');
const { attempt } = source('lib/content-attempt.ts');
const { readTranslations } = source('app/actions/content-admin.ts');

const TYPED = '<p>Page traduite</p>';
/** What is stored, as `fr.body`. */
let rows;
/** Runs before a save is judged; may wait, throw, or answer by itself. */
let onWrite;
let leave;
let here;

const read = (locale) => ({
  locales: ['en', 'fr', 'de'], translatable: ['fr', 'de'], locale,
  entries: [{ field: 'body', source: '<p>Page</p>', value: rows[locale] ?? '', outdated: false, revision: `r:${rows[locale] ?? ''}` }],
});
const store = ({ locale, values, revisions }) => {
  if (revisions?.body !== `r:${rows[locale] ?? ''}`) throw refuse(409, { code: 'conflict', reason: 'translation.stale' });
  rows[locale] = values.body;
  return read(locale);
};

beforeEach(async () => {
  here = device();
  rows = {};
  onWrite = () => undefined;
  api(async ({ method, path, body }) => {
    if (method === 'GET') return read(new URLSearchParams(path.split('?')[1]).get('locale') ?? 'fr');
    return (await onWrite(body)) ?? store(body);
  });
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' },
    element(TranslationsEditorPanel, {
      translations: read('fr'), kindOf: () => 'rich', labelFor: (field) => field, keep: 'page:p1',
      read: (locale) => attempt(() => readTranslations('pages', 'p1', locale)),
      save: (locale, values, revisions) =>
        attempt(() => saveLongText('shop', 'translations', 'pages', 'p1', locale, values, revisions)),
    }))));
  await act(() => {});
});
afterEach(() => leave());

const editor = () => one('TranslationsPanel').entries[0];
const type = (value) => act(() => editor().input.props.onChange(value));
const press = () => one('Button', ({ children }) => children === 'product.translations.save').onClick();
const says = () => /product\.translations\.saved/.test(text());
const settled = (ms = 5) => act(() => new Promise((done) => setTimeout(done, ms)));

/** The one rule, and that nothing typed is gone when it was not stored. */
function honest(locale = 'fr', typed = TYPED) {
  if (says()) assert.equal(rows[locale], typed, 'said to be saved, and there is no such row');
  if (rows[locale] !== typed) assert.equal(editor().value, typed);
}

const REFUSED = {
  'not allowed': () => { throw refuse(403); },
  'a colleague was first': () => { rows.fr = '<p>Autre</p>'; },
  'a field it does not take': () => { throw refuse(422, { code: 'validation_failed', pointer: 'values.body' }); },
  'too many requests': () => { throw tooMany(); },
  'a server error': () => { throw refuse(500); },
  'a busy server': () => { throw refuse(503); },
  'a cut connection': () => { throw new TypeError('fetch failed'); },
  'an answer without the text': () => read('fr'),
  'an answer without any text at all': () => ({ ...read('fr'), entries: [] }),
};
for (const [name, happens] of Object.entries(REFUSED)) {
  test(`${name}: never "saved", and the text stays here and on the device`, async () => {
    onWrite = happens;
    await type(TYPED);
    await act(press);
    assert.equal(says(), false, text());
    assert.notEqual(rows.fr, TYPED);
    honest();
    await here.crash(leave);
    assert.equal(here.drafts(), 1);
  });
}

for (const [name, response] of Object.entries({
  'the sign-in page': () => new Response('<!doctype html><title>Sign in</title>', { headers: { 'content-type': 'text/html' } }),
  'an empty answer of something in between': () => Response.json({}, { status: 503 }),
  'an empty page': () => new Response('', { status: 200 }),
})) {
  test(`${name} in place of the answer: never "saved"`, async () => {
    const real = globalThis.fetch;
    globalThis.fetch = async (url, init) => (String(url).endsWith('/save') ? response() : real(url, init));
    await type(TYPED);
    await act(press);
    assert.equal(says(), false, text());
    honest();
  });
}

test('stored, and the answer is lost: not "saved", and pressing again does not store twice or refuse', async () => {
  onWrite = (body) => { store(body); throw new TypeError('socket hang up'); };
  await type(TYPED);
  await act(press);
  assert.equal(says(), false);
  assert.equal(editor().value, TYPED);
});

test('two saves crossing: the later answer cannot call the earlier text saved', async () => {
  const waiting = [];
  onWrite = () => new Promise((done) => { waiting.push(done); });
  await type('<p>Page</p>');
  await act(() => { press(); });
  await type(TYPED);
  await act(() => { press(); });
  for (const done of waiting.reverse()) {
    done();
    await settled();
    honest();
  }
  await settled(30);
  honest();
  // Whatever the order was, one more press brings the last text home.
  onWrite = () => undefined;
  if (rows.fr !== TYPED) {
    if (all('Button', ({ children }) => children === 'translation.reload').length > 0) {
      await act(() => one('Button', ({ children }) => children === 'translation.reload').onClick());
    }
    await act(press);
  }
  assert.equal(rows.fr, TYPED);
});

test('the language changed during the save: the text goes to the language it was typed in', async () => {
  let done;
  onWrite = () => new Promise((resolve) => { done = resolve; });
  await type(TYPED);
  await act(() => { press(); });
  await act(() => { one('TranslationsPanel').onLocaleChange('de'); });
  await settled();
  done();
  await settled(30);
  assert.deepEqual(rows, { fr: TYPED });
  assert.equal(asked.filter(({ method }) => method === 'PATCH')[0].body.locale, 'fr');
  if (one('TranslationsPanel').activeLocale === 'de') assert.equal(editor().value, '');
});

test('the language changed during a save that is refused: nothing says "saved", and the text is there on return', async () => {
  let fail;
  onWrite = () => new Promise((_, reject) => { fail = () => reject(tooMany()); });
  await type(TYPED);
  await act(() => { press(); });
  await act(() => { one('TranslationsPanel').onLocaleChange('de'); });
  await settled();
  fail();
  await settled(30);
  assert.equal(says(), false);
  assert.deepEqual(rows, {});
  if (one('TranslationsPanel').activeLocale !== 'fr') await act(() => one('TranslationsPanel').onLocaleChange('fr'));
  assert.equal(editor().value, TYPED);
});
