/**
 * Web · tests/theme-editor-pickers.test.mjs
 * Settings of a theme that point at content: chosen from what there is, said to
 * be missing when it is gone, connected to a field and given back.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { afterEach, test } from 'node:test';

import { act, all, api, asked, element, mount, one, refuse, source, text } from './mount.mjs';

const { SettingRow } = source('components/theme-editor/SettingRow.tsx');
const { TypeSettingsCard } = source('components/content-types/TypeSettingsCard.tsx');

const { useState } = createRequire(import.meta.url)('react');
const PIE = { handle: 'pie', title: 'Apple pie', subtitle: null, published: true };
const TITLE = { handle: 'title', title: 'Title', subtitle: 'single_line_text', published: true };
const answers = (found) =>
  api(({ path }) => {
    const query = new URL(`http://x${path}`).searchParams;
    const matches = found[query.get('type')] ?? [];
    const names = query.get('handles')?.split(',');
    return { matches: names ? matches.filter(({ handle }) => names.includes(handle)) : matches };
  });
const about = { record: 'entry', contentType: 'recipe' };

let leaving = async () => {};
afterEach(() => leaving());

/** A row that keeps what is changed in it, as the editor does. */
async function row(setting, values = {}, more = {}) {
  const sent = [];
  const held = { ...values };
  const props = () => ({
    setting: { id: 'x', label: 'Label', ...setting }, values: { ...held }, about, connectable: true, disabled: false,
    onChange: (id, value) => { held[id] = value; sent.push([id, value]); }, ...more,
  });
  let render;
  function Held() {
    const [, again] = useState(0);
    render = () => again((n) => n + 1);
    return element(SettingRow, props());
  }
  const gone = await mount(element(Held, {}));
  const leave = () => { leaving = async () => {}; return gone(); };
  leaving = leave;
  await act(() => {});
  return { sent, held, leave, again: () => act(render) };
}
const press = async (words) => {
  await act(() => one('Button', ({ children }) => children === words).onClick());
  // A search is asked a moment after its box opens.
  if (all('TextField', ({ type }) => type === 'search').length > 0) {
    for (let tries = 0; tries < 50 && !asked.at(-1)?.path.includes('q='); tries += 1) await act(() => {});
    await act(() => {});
  }
};
const queries = () => asked.map(({ path }) => Object.fromEntries(new URL(`http://x${path}`).searchParams));
/** Plain elements, found by what React gave them. */
const elements = (matches) => {
  const found = [];
  const walk = (node) => {
    const key = Object.keys(node).find((name) => name.startsWith('__reactProps'));
    if (key && matches(node[key], node)) found.push(node[key]);
    node.childNodes.forEach(walk);
  };
  walk(document.body);
  return found;
};
const rows = () => elements(({ className }) => className === 'match-row');
const pressed = (words) => elements((props, node) => 'aria-pressed' in props && words.test(node.textContent))[0];

test('an entry is chosen from its type and shown by its name', async () => {
  answers({ entry: [PIE], content_type: [{ ...PIE, handle: 'recipe' }] });
  const { sent, leave, again } = await row({ type: 'metaobject', metaobject_type: 'recipe' });
  assert.match(text(), /themes\.picker\.nothing/);
  assert.equal(all('TextField').length, 0, 'nothing to type a handle into');
  await press('themes.picker.choose');
  assert.deepEqual(queries().filter(({ type }) => type === 'entry'), [{ type: 'entry', of: 'recipe', q: '' }]);
  await act(() => rows()[0].onClick());
  assert.deepEqual(sent, [['x', 'pie']]);
  await again();
  assert.match(text(), /Apple pie/);
  await press('themes.picker.clear');
  assert.deepEqual(sent.at(-1), ['x', '']);
  await leave();
});

test('what was deleted or renamed is said to be missing, and stays until somebody changes it', async () => {
  for (const [setting, value, key] of [
    [{ type: 'metaobject', metaobject_type: 'recipe' }, 'gone', 'entry'], [{ type: 'page' }, 'gone', 'page'], [{ type: 'blog' }, 'gone', 'blog'],
    [{ type: 'article' }, 'news/gone', 'article'], [{ type: 'content_type' }, 'gone', 'contentType'], [{ type: 'content_field' }, 'gone', 'field'],
    [{ type: 'metaobject_list', metaobject_type: 'recipe' }, ['gone'], 'entry'], [{ type: 'content_field_list' }, 'gone', 'field'],
  ]) {
    answers({});
    const { sent, leave } = await row(setting, { x: value });
    assert.match(text(), new RegExp(`${[value].flat()[0]}.*themes\\.picker\\.${key}\\.missing`), setting.type);
    assert.deepEqual(sent, []);
    await leave();
  }
});

test('nothing is called missing while it cannot be asked', async () => {
  api(() => { throw new TypeError('fetch failed'); });
  const { leave } = await row({ type: 'page' }, { x: 'about' });
  assert.doesNotMatch(text(), /missing/);
  assert.match(text(), /about/);
  await leave();
});

test('fields come from the type the setting beside them names, in the order they were chosen', async () => {
  answers({ content_field: [TITLE, { ...TITLE, handle: 'note', title: 'Note' }] });
  const setting = { type: 'content_field_list', content_type_setting: 'kind', field_types: ['url'] };
  const first = await row(setting, { x: '' });
  assert.match(text(), /themes\.picker\.field\.typeFirst/);
  await first.leave();

  const { sent, leave } = await row(setting, { kind: 'dish', x: 'note' });
  await press('themes.picker.field.add');
  assert.deepEqual(queries().at(-1), { type: 'content_field', of: 'dish', kinds: 'url', q: '' });
  assert.equal(rows().length, 1, 'the chosen one is not offered again');
  await act(() => rows()[0].onClick());
  assert.deepEqual(sent, [['x', 'note, title']]);
  await leave();
});

test('a list of entries takes fifty, whatever the theme says', async () => {
  const names = Array.from({ length: 50 }, (_, at) => `e${at}`);
  answers({ entry: names.map((handle) => ({ ...PIE, handle })) });
  const { leave } = await row({ type: 'metaobject_list', metaobject_type: 'recipe', limit: 80 }, { x: names });
  assert.match(text(), /themes\.picker\.full \{"limit":50\}/);
  assert.equal(one('Button', ({ children }) => children === 'themes.picker.entry.add').disabled, true);
  await leave();
});

test('a setting is connected to a field that fits, and given back what it held', async () => {
  answers({ content_field: [TITLE] });
  const { sent, leave, again } = await row({ type: 'text' }, { x: 'Fixed words' });
  await press('themes.connect.open');
  assert.deepEqual(queries().at(-1), { type: 'content_field', fits: 'text', of: 'recipe', q: '' });
  await act(() => rows()[0].onClick());
  assert.deepEqual(sent.splice(0), [['x:fixed', 'Fixed words'], ['x', '{{ metaobject.title.value }}']]);
  await again();
  assert.match(text(), /themes\.connect\.from\.entry › Title/);
  assert.match(text(), /themes\.connect\.whileEmpty .*Fixed words/);
  assert.equal(all('TextField').length, 0, 'the field decides now');
  await press('themes.connect.disconnect');
  assert.deepEqual(sent, [['x', 'Fixed words']]);
  await leave();
});

test('a connection says why it shows nothing', async () => {
  answers({});
  const missing = await row({ type: 'text' }, { x: '{{ metaobject.gone.value }}' });
  assert.match(text(), /themes\.connect\.fieldMissing/);
  await missing.leave();
  const elsewhere = await row({ type: 'text' }, { x: '{{ article.metafields.custom.note.value }}' });
  assert.match(text(), /themes\.connect\.elsewhere/);
  await elsewhere.leave();
  const entry = await row({ type: 'text' }, { x: '{{ metaobjects.recipe.gone.title.value }}' });
  assert.match(text(), /themes\.connect\.entryMissing/);
  await entry.leave();
});

test('words written around a field stay in a box to write in', async () => {
  answers({ content_field: [TITLE] });
  const { leave } = await row({ type: 'text' }, { x: 'For {{ metaobject.title.value }}' });
  assert.equal(one('TextField').value, 'For {{ metaobject.title.value }}');
  await leave();
});

test('a yes or no and the theme’s own settings are not connected', async () => {
  answers({});
  const box = await row({ type: 'checkbox' }, { x: true });
  assert.equal(all('Button').length, 0);
  await box.leave();
  const theme = await row({ type: 'text' }, { x: '' }, { connectable: false });
  assert.equal(all('Button').length, 0);
  await theme.leave();
});

test('a list template is chosen, and one the theme lost is named and kept', async () => {
  const value = { hasPages: true, onStorefront: true, address: 'recipes', order: 'newest', listTemplateSuffix: 'gone' };
  const changed = [];
  const card = (listTemplates) => element(TypeSettingsCard, {
    typeName: 'Recipe', fields: [], saved: value, value, disabled: false, redirects: true, listTemplates,
    onChange: (next) => changed.push(next), onRedirects() {}, errorFor: () => undefined,
  });
  const leave = await mount(card(['grid']));
  const select = one('Select', ({ label }) => label === 'contentType.listTemplateSuffix');
  assert.deepEqual(select.options.map(({ value: name }) => name), ['', 'grid', 'gone']);
  assert.equal(select.helpText, 'contentType.listTemplateSuffix.gone');
  await act(() => select.onChange('grid'));
  await act(() => select.onChange(''));
  assert.deepEqual(changed.map(({ listTemplateSuffix }) => listTemplateSuffix), ['grid', null]);
  await leave();
  const unread = await mount(card(null));
  assert.equal(all('Select', ({ label }) => label === 'contentType.listTemplateSuffix').length, 0);
  await unread();
});

const ID = '0192f0c0-1111-4222-8333-444455556666';
const PICTURE = {
  id: ID, name: 'sea.jpg', url: `http://api.test/files/s1/files/${ID}-sea.jpg?v=1`, alt: 'The sea', width: 800, height: 600, mimeType: 'image/jpeg',
  sizeBytes: 9, status: 'ready', version: 3, focalPoint: null, usedIn: [], locked: false, createdAt: '2026-01-01T00:00:00Z',
};
const LIMITS = { maxBytes: 9, maxVideoBytes: 9, types: [], resizesImages: true };
/** Files of one store: what is asked of it is kept in `asked`. */
const files = (held, permissions = ['files.write']) =>
  api(({ method, path }) => {
    if (path.startsWith('/files/limits')) return LIMITS;
    if (path.startsWith('/platform/module-access')) return [];
    if (path.startsWith('/files/library')) return { items: held, total: held.length, page: 1, pageSize: 24 };
    if (path.startsWith('/files/files/')) {
      const found = held.find(({ id }) => path.includes(id));
      if (!found) throw refuse(404, { code: 'not_found' });
      return method === 'PATCH' ? { ...found, version: 4 } : found;
    }
    return { user: { id: 'u' }, storeId: 's1', stores: [{ id: 's1', handle: 'shop' }], permissions, matches: [] };
  });

test('a picture is chosen from Files, edited, changed and taken away', async () => {
  files([PICTURE]);
  const { sent, leave, again } = await row({ type: 'image_picker' });
  assert.match(text(), /themes\.picker\.nothing/);
  assert.equal(all('TextField').length, 0, 'no address has to be typed');
  await press('themes.file.image.choose');
  assert.match(asked.find(({ path }) => path.startsWith('/files/library')).path, /kind=image/);
  await act(() => pressed(/sea\.jpg/).onClick());
  await act(() => one('Modal').primaryAction.onAction());
  assert.deepEqual(sent.splice(0), [['x', PICTURE.url]]);
  await again();
  assert.match(text(), /sea\.jpg.*themes\.file\.alt \{"alt":"The sea"\}/);
  await press('themes.file.editPicture');
  assert.equal(one('TextField', ({ label }) => label === 'files.alt').value, 'The sea');
  assert.equal(all('Button', ({ children }) => children === 'files.delete').length, 0, 'a file is deleted in Files, not here');
  await act(() => one('Modal').onClose());
  await press('themes.file.remove');
  assert.deepEqual(sent, [['x', '']]);
  await leave();
});

test('new alternative text is saved in Files and the page is drawn again, the theme unchanged', async () => {
  files([PICTURE]);
  let drawn = 0;
  const { PreviewRefresh } = source('components/theme-editor/FileSetting.tsx');
  const sent = [];
  leaving = await mount(element(PreviewRefresh.Provider, { value: () => { drawn += 1; } }, element(SettingRow, {
    setting: { id: 'x', label: 'Label', type: 'image_picker' }, values: { x: PICTURE.url }, about, connectable: true, onChange: (...one) => sent.push(one),
  })));
  await act(() => {});
  await press('themes.file.editPicture');
  await act(() => one('TextField', ({ label }) => label === 'files.alt').onChange('Waves'));
  await act(() => one('Modal').primaryAction.onAction());
  assert.deepEqual(asked.find(({ method }) => method === 'PATCH').body, { version: 3, alt: 'Waves' });
  assert.equal(drawn, 1);
  assert.deepEqual(sent, []);
});

test('an address typed in an older theme stays, can be changed by hand and offers Files', async () => {
  files([PICTURE]);
  const { sent, leave } = await row({ type: 'image_picker' }, { x: 'https://cdn.example/a.jpg' });
  assert.equal(one('TextField').value, 'https://cdn.example/a.jpg');
  await act(() => one('TextField').onChange('https://cdn.example/b.jpg'));
  assert.deepEqual(sent, [['x', 'https://cdn.example/b.jpg']]);
  assert.equal(all('Button', ({ children }) => children === 'themes.file.image.change').length, 1);
  await leave();
});

test('a file that is gone is said to be, and nothing is changed by looking', async () => {
  files([]);
  const { sent, leave } = await row({ type: 'image_picker' }, { x: PICTURE.url });
  assert.match(text(), /themes\.file\.image\.missing/);
  assert.deepEqual(sent, []);
  await leave();
  api(() => { throw new TypeError('fetch failed'); });
  const unread = await row({ type: 'image_picker' }, { x: PICTURE.url });
  assert.doesNotMatch(text(), /missing/, 'not said while it cannot be asked');
  await unread.leave();
});

test('a video is chosen from the videos in Files, and somebody who may not change files is not offered to', async () => {
  const video = { ...PICTURE, name: 'sea.mp4', mimeType: 'video/mp4' };
  files([video], []);
  const { leave } = await row({ type: 'video' }, { x: PICTURE.url });
  assert.match(text(), /sea\.mp4/);
  assert.equal(all('Button', ({ children }) => children === 'themes.file.edit').length, 0);
  await press('themes.file.video.change');
  assert.match(asked.find(({ path }) => path.startsWith('/files/library')).path, /kind=video/);
  await leave();
});
