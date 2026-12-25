/**
 * Web · tests/menu-translations.test.mjs
 * Translating a menu beside the menu: neither loses the other's typing.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, called, element, given, mount, one, refuse, source, text } from './mount.mjs';

const { LanguageNames } = source('components/LanguageNames.tsx');
const { MenuEditor } = source('components/MenuEditor.tsx');

const item = (id, title, children = []) => ({ id, title, target: 'home', url: '/', subjectId: null, children });
const menuOf = (items, version = 1) => ({ id: 'm1', version, title: 'Main', handle: 'main-menu', isDefault: true, items, links: [] });
const ABOUT = item('a', 'About', [item('b', 'Team')]);

/** An API that keeps one menu and its French. */
function shop(items = [ABOUT]) {
  const state = { menu: menuOf(items), fr: {}, refusal: null };
  const words = (locale = 'fr') => ({
    locales: ['en', 'fr', 'de'], translatable: ['fr', 'de'], locale,
    entries: [['title', state.menu.title], ...state.menu.items.flatMap((i) => [i, ...i.children]).map((i) => [`item:${i.id}`, i.title])]
      .map(([field, source]) => ({ field, source, value: (locale === 'fr' && state.fr[field]) || '', outdated: false })),
  });
  api(({ method, path, body }) => {
    if (path.startsWith('/content/menu_link_')) return [];
    if (state.refusal) throw state.refusal;
    if (path.includes('/translations')) {
      if (method === 'PATCH') Object.assign(state.fr, body.values);
      return words(new URL(path, 'http://x').searchParams.get('locale') || body?.locale || 'fr');
    }
    if (method === 'PATCH') state.menu = { ...state.menu, ...body, version: body.version + 1 };
    return state.menu;
  });
  return { state, words };
}
let leave = null;
afterEach(async () => { await leave?.(); leave = null; });
const open = async (menu, translations, rest = {}, names = {}) => {
  leave = await mount(element(LanguageNames, { names },
    element(MenuEditor, { handle: 'shop', menu, canManage: true, translations, ...rest })));
};
const panel = () => one('TranslationsPanel');
const values = () => Object.fromEntries(panel().entries.map((entry) => [entry.field, entry.value]));
const type = (field, value) => act(() => panel().onChange(field, value));
const press = (words) => act(() => one('Button', called(words)).onClick());
const saveMenu = () => act(() => one('ContextualSaveBar').saveAction.onAction());
const rename = (title) => act(() => one('TextField', (props) => props.label === 'menu.field.menuTitle').onChange(title));

test('only what was typed is sent, and the menu being edited stays as it is', async () => {
  const { state, words } = shop();
  await open(state.menu, words());
  assert.deepEqual(panel().entries.map((entry) => entry.label), [
    'menu.translations.title', 'menu.translations.label {"item":"About"}', 'menu.translations.label {"item":"About > Team"}',
  ]);
  await rename('Main, renamed');
  await type('item:b', 'Équipe');
  await press('product.translations.save');
  assert.deepEqual(asked.at(-1).body, { locale: 'fr', values: { 'item:b': 'Équipe' } });
  assert.equal(values()['item:b'], 'Équipe');
  assert.equal(one('TextField', (props) => props.label === 'menu.field.menuTitle').value, 'Main, renamed');
  assert.equal(all('ContextualSaveBar').length, 1, 'the menu is still unsaved');
});

test('an unsaved item says it waits for the menu; saving brings it in and keeps the typing', async () => {
  const { state, words } = shop();
  await open(state.menu, words());
  await type('item:a', 'À propos');
  await act(() => given((props) => props.className === 'df-menutree__add').onClick());
  const field = (label) => one('TextField', (props) => props.label === label);
  await act(() => field('menu.field.label').onChange('Contact'));
  await act(() => field('menu.field.link').onChange('https://example.com/contact'));
  await act(() => one('Modal', (props) => props.open && props.title === 'menu.item.add').primaryAction.onAction());
  assert.match(text(), /Contactmenu\.translations\.unsaved/);
  assert.equal(panel().entries.length, 3);

  await saveMenu();
  assert.doesNotMatch(text(), /menu\.translations\.unsaved/);
  assert.equal(panel().entries.at(-1).source, 'Contact');
  assert.equal(values()['item:a'], 'À propos');
  assert.equal(state.fr['item:a'], undefined, 'saving the menu does not save a translation');
});

test('a save with no answer keeps the words', async () => {
  const { state, words } = shop();
  await open(state.menu, words());
  await type('item:a', 'À propos');
  state.refusal = new TypeError('Failed to fetch');
  await press('product.translations.save');
  assert.match(text(), /cms\.save\.unreachable/);
  assert.equal(values()['item:a'], 'À propos');
});

test('an item somebody else removed: said in words, and the rest of the typing stays', async () => {
  const { state, words } = shop();
  await open(state.menu, words());
  await type('item:a', 'À propos');
  await type('item:b', 'Équipe');
  state.refusal = refuse(422, { reason: 'translation.field.notTranslatable', params: { field: 'item:b' } });
  await press('product.translations.save');
  assert.match(text(), /translation\.stale/);
  assert.doesNotMatch(text(), /item:b/);
  state.refusal = null;
  state.menu = menuOf([item('a', 'About')], 2);
  await press('translation.reload');
  assert.deepEqual(values(), { title: '', 'item:a': 'À propos' });
  assert.doesNotMatch(text(), /translation\.stale/);
});

test('typing in one language is there again after a look at another', async () => {
  const { state, words } = shop();
  await open(state.menu, words());
  await type('item:a', 'À propos');
  await act(() => panel().onLocaleChange('de'));
  assert.equal(values()['item:a'], '');
  await act(() => panel().onLocaleChange('fr'));
  assert.equal(values()['item:a'], 'À propos');
});

test('one language: a sentence, and the way to add another only for who may', async () => {
  const { state } = shop();
  const single = { locales: ['fr-CA'], translatable: [], locale: null, entries: [] };
  await open(state.menu, single, { languagesUrl: '/store/shop/settings/languages' }, { 'fr-CA': 'français (Canada)' });
  assert.match(text(), /menu\.translations\.none \{"language":"français \(Canada\)"\}/);
  assert.equal(one('Link').url, '/store/shop/settings/languages');
  await leave();
  await open(state.menu, single);
  assert.equal(all('Link').length, 0);
});

test('translations that could not be read are not called missing', async () => {
  const { state } = shop();
  await open(state.menu, null);
  assert.equal(all('TranslationsPanel').length, 0);
  assert.doesNotMatch(text(), /translations/);
});
