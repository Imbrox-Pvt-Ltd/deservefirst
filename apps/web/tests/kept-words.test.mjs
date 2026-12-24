/**
 * Web · tests/kept-words.test.mjs
 * Text that is not put back is always named and can always be copied, whatever
 * kind of value it is and whichever editor kept it; and a line of a search
 * listing somebody else saved holds back only itself.
 *
 * Every editor that keeps text is listed here: one that is not, or that keeps a
 * part it has no name for, fails.
 * Layer: web/tests.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test } from 'node:test';

import { device } from './device.mjs';
import { definition, entry, props as entryProps } from './entry-form.mjs';
import { act, all, api, element, mount, one, source, window } from './mount.mjs';

const kept = source('components/platform/DeviceDraft.tsx');
const { DraftsOf, useDeviceDraft } = kept;
const { UnsavedGuardProvider } = source('components/platform/UnsavedGuard.tsx');
const { draftPlace, markOf } = source('lib/device-drafts.ts');

const listing = { title: 'Old title', description: 'Old description', canonicalUrl: null, noIndex: false, noFollow: false };
const record = {
  id: 'r1', version: 1, title: 'Before', body: '<p>before</p>', handle: 'before', status: 'draft', excerpt: null,
  publishedAt: null, scheduledAt: null, templateSuffix: null, tags: [], image: null, blogId: 'b1', authorUserId: null,
  authorName: null, commentPolicy: 'disabled', fields: {},
};
const own = (key, type) => ({
  id: key, namespace: 'custom', key, name: `Own ${key}`, description: null, type, contentTypeId: null, onStorefront: true, version: 1,
});
const fields = {
  definitions: [own('note', 'multi_line_text'), own('story', 'rich_text'), own('fresh', 'boolean'), own('related', 'list.page_reference')],
  values: {}, entries: [{ id: 'p1', name: 'Known page', status: 'published' }], files: [],
};
const shared = {
  handle: 'shop', rights: { manage: true, publish: true, comments: true }, clock: { timeZone: 'UTC', locale: 'en' },
  templates: [], revisions: [], history: [], fields,
};
const blogs = [{ id: 'b1', title: 'News' }, { id: 'b2', title: 'Recipes' }];
const policy = { id: 'p', policyType: 'refund', title: 'Refunds', handle: 'refund', body: '', published: true, purpose: '', version: 1 };
const french = {
  locale: 'fr', locales: ['en', 'fr'], translatable: ['fr'],
  entries: ['title', 'body'].map((field) => ({ field, source: 'Before', value: '', outdated: false, revision: 'r1' })),
};

/** By the file that keeps it. `kind` and `record` say where on the device. */
const EDITORS = {
  'BlogPostEditor.tsx': {
    kind: 'post', record: 'r1',
    draw: (more = {}) => element(source('components/BlogPostEditor.tsx').BlogPostEditor, {
      ...shared, post: { ...record, ...more.record }, seo: { ...listing, ...more.seo }, blogs, tags: [],
      authors: [{ authorUserId: 'ann', authorName: 'Ann Lee' }], viewerId: 'ann',
    }),
  },
  'BlogDetail.tsx': {
    kind: 'blog', record: 'r1',
    draw: (more = {}) => element(source('components/BlogDetail.tsx').BlogDetail, {
      ...shared, blog: { ...record, ...more.record }, seo: { ...listing, ...more.seo },
    }),
  },
  'MenuEditor.tsx': {
    kind: 'menu', record: 'm1',
    draw: () => element(source('components/MenuEditor.tsx').MenuEditor, {
      handle: 'shop', menu: { id: 'm1', version: 1, title: 'Main', handle: 'main', isDefault: false, items: [], links: [] }, canManage: true,
    }),
  },
  'PageEditor.tsx': {
    kind: 'page', record: 'r1',
    draw: (more = {}) => element(source('components/PageEditor.tsx').PageEditor, {
      ...shared, page: { ...record, ...more.record }, seo: { ...listing, ...more.seo },
    }),
  },
  'MetaobjectEntryForm.tsx': {
    kind: 'entry', record: 'e',
    draw: (more = {}) => element(source('components/MetaobjectEntryForm.tsx').MetaobjectEntryForm, {
      ...entryProps, definition, entry: { ...entry, ...more.record }, seo: { ...listing, ...more.seo },
    }),
  },
  'PolicySettings.tsx': {
    kind: 'policies', record: 'all',
    draw: () => element(source('components/PolicySettings.tsx').PolicySettings, { handle: 'shop', policies: [policy], canManage: true }),
  },
  'TranslationsEditorPanel.tsx': {
    kind: 'translation', record: 'post:r1:fr',
    draw: () => element(source('components/TranslationsEditorPanel.tsx').TranslationsEditorPanel, {
      translations: french, read: async () => ({ ok: true, data: french }), save: async () => ({ ok: true, data: french }),
      labelFor: (field) => `article.field.${field}`, keep: 'post:r1', kindOf: (field) => (field === 'body' ? 'rich' : 'line'),
    }),
  },
};
const LISTED = ['BlogPostEditor.tsx', 'PageEditor.tsx', 'BlogDetail.tsx', 'MetaobjectEntryForm.tsx'];

/** Something of the kind a part holds, and words that must be among those copied. */
const SAMPLES = {
  tags: [['summer', 'soup'], /summer, soup/],
  image: [{ fileId: 'f1', url: 'https://a.example/soup.png', alt: 'A bowl' }, /A bowl https:\/\/a\.example\/soup\.png/],
  visibility: [{ state: 'visible', at: '2026-01-02T10:00' }, /(page\.visibility\.visible|metaobject\.status\.published) \(2026-01-02 10:00\)/],
  blogId: ['b2', /Recipes/],
  authorUserId: ['ann', /Ann Lee/],
  commentPolicy: ['open', /cms\.comments\.open/],
  items: [[{ id: 'i', title: 'About', url: '/about', children: [{ id: 'j', title: 'Team', url: '/team', children: [] }] }], /About \(\/about\)\n {2}Team \(\/team\)/],
  'listing.noIndex': [true, /common\.yes/],
  'listing.noFollow': [true, /common\.yes/],
  'fields.custom.fresh': [true, /common\.yes/],
  'fields.custom.related': [['p1', 'p2'], /Known page, p2/],
};
const sampleOf = (name) => SAMPLES[name] ?? [`Mine ${name}`, new RegExp(`Mine ${name.replaceAll('.', '\\.')}`)];

let here;
let leave = null;
let copied;
beforeEach(() => {
  here = device();
  copied = null;
  api(() => []);
  globalThis.ClipboardItem = class { constructor(parts) { Object.assign(this, parts); } };
  navigator.clipboard = { write: async ([item]) => {
    copied = { plain: await item['text/plain'].text(), html: item['text/html'] ? await item['text/html'].text() : null };
  } };
});
afterEach(async () => { kept.useDeviceDraft = useDeviceDraft; await leave?.(); leave = null; });

const open = async (screen) => {
  leave = await mount(element(UnsavedGuardProvider, null, element(DraftsOf, { person: 'ann', store: 's1' }, screen)));
  await act(() => {});
};
const plant = ({ kind, record: id }, held) => here.state.kept.set(
  `${draftPlace({ person: 'ann', store: 's1' }, kind, id)}1`, JSON.stringify({ at: new Date().toISOString(), fields: held }),
);
const buttons = (words) => all('Button', ({ children }) => children === words);
const press = (words) => act(() => buttons(words)[0].onClick());
/** The line that names what is not put back. */
const named = () => all('Text', ({ children }) => typeof children === 'string' && children.startsWith('unsaved.device.left'))[0]?.children ?? '';

test('every editor that keeps text is in this list', () => {
  const folder = join(import.meta.dirname, '../components');
  const keeping = readdirSync(folder, { recursive: true })
    .filter((file) => file.endsWith('.tsx') && !file.endsWith('DeviceDraft.tsx') && /\buseDeviceDraft[<(]/.test(readFileSync(join(folder, file), 'utf8')));
  assert.deepEqual(keeping.sort(), Object.keys(EDITORS).sort());
});

for (const [file, editor] of Object.entries(EDITORS)) {
  test(`${file}: every part it keeps has a name, and is copied when it is not put back`, async () => {
    let parts;
    kept.useDeviceDraft = (options) => {
      if (options.kind === editor.kind) parts = options;
      return useDeviceDraft(options);
    };
    await open(editor.draw());
    const names = Object.keys(parts.base);
    assert.ok(names.length > 0);
    await leave();
    leave = null;

    plant(editor, Object.fromEntries(names.map((name) => [name, { was: 'older', now: sampleOf(name)[0] }])));
    await open(editor.draw());
    assert.equal(buttons('unsaved.device.restore').length, 0);
    await press('unsaved.device.copy');
    for (const name of names) {
      const { label } = parts.tell(name, sampleOf(name)[0]);
      assert.notEqual(label, name, `${name} has no name of its own`);
      assert.ok(named().includes(label), `${name} is not named: ${named()}`);
      assert.match(copied.plain, sampleOf(name)[1]);
      // A place that reads HTML gets all of it too.
      if (copied.html) assert.match(copied.html, sampleOf(name)[1]);
    }
  });

  test(`${file}: emptied, or no longer a part of the form, is said and never only to be deleted`, async () => {
    let parts;
    kept.useDeviceDraft = (options) => {
      if (options.kind === editor.kind) parts = options;
      return useDeviceDraft(options);
    };
    await open(editor.draw());
    const [first] = Object.entries(parts.base).find(([, value]) => typeof value === 'string' && value !== '') ?? [];
    await leave();
    leave = null;
    const gone = { 'fields.custom.gone': { was: 'x', now: 'An hour' } };
    plant(editor, { ...gone, ...(first ? { [first]: { was: 'older', now: '' } } : {}) });
    await open(editor.draw());
    await press('unsaved.device.copy');
    assert.match(copied.plain, /An hour/);
    if (first) assert.match(named(), /unsaved\.device\.emptied/);
  });
}

for (const [file, part] of [
  ['PolicySettings.tsx', 'refund'], ['BlogPostEditor.tsx', 'body'], ['PageEditor.tsx', 'body'], ['TranslationsEditorPanel.tsx', 'body'],
]) {
  test(`${file}: a formatted text is copied as text and as formatting, never as its source`, async () => {
    plant(EDITORS[file], { [part]: { was: 'older', now: '<p>Thirty <strong>days</strong></p>' } });
    await open(EDITORS[file].draw());
    await press('unsaved.device.copy');
    assert.match(copied.plain, /Thirty days/);
    assert.doesNotMatch(copied.plain, /[<>]/);
    assert.match(copied.html, /<strong>days<\/strong>/);
  });
}

for (const file of LISTED) {
  const editor = EDITORS[file];
  const edit = async () => { if (buttons('cms.listing.edit').length) await press('cms.listing.edit'); };
  const line = (label) => one('TextField', (props) => props.label === label);
  const describe = async (words) => {
    await edit();
    await act(() => line('page.seo.metaDescription').onChange(words));
  };
  const crash = async () => { await here.crash(leave); leave = null; };

  test(`${file}: a description comes back beside a search title somebody else saved`, async () => {
    await open(editor.draw());
    await describe('Mine');
    await crash();
    await open(editor.draw({ seo: { title: 'Their title' } }));
    assert.equal(named(), '');
    await press('unsaved.device.restore');
    await edit();
    assert.deepEqual([line('page.seo.pageTitle').value, line('page.seo.metaDescription').value], ['Their title', 'Mine']);
  });

  test(`${file}: a description somebody else saved stays, and mine is named and copied beside what comes back`, async () => {
    await open(editor.draw());
    await describe('Mine');
    await act(() => one('Checkbox', ({ label }) => label === 'page.seo.noIndex').onChange(true));
    await crash();
    await open(editor.draw({ seo: { description: 'Theirs' } }));
    assert.match(named(), /page\.seo\.metaDescription/);
    assert.doesNotMatch(named(), /page\.seo\.noIndex/);
    await press('unsaved.device.restore');
    await edit();
    assert.equal(line('page.seo.metaDescription').value, 'Theirs');
    assert.equal(one('Checkbox', ({ label }) => label === 'page.seo.noIndex').checked, true);
    await press('unsaved.device.copy');
    assert.equal(copied.plain, 'Mine');
  });
}

for (const file of LISTED) {
  test(`${file}: after "reload and keep my text" it is offered once, over what is newer, and can be copied by name`, async () => {
    const editor = EDITORS[file];
    let form;
    kept.useDeviceDraft = (options) => {
      const answer = useDeviceDraft(options);
      if (options.kind === editor.kind) form = answer;
      return answer;
    };
    const { reload } = window.location;
    window.location.reload = () => {};
    try {
      await open(editor.draw());
      await press('cms.listing.edit');
      await act(() => one('TextField', ({ label }) => label === 'page.seo.pageTitle').onChange('My title'));
      await act(() => one('TextField', ({ label }) => label === 'page.seo.metaDescription').onChange('Mine'));
      await act(() => form.reload());
      await here.crash(leave);
      leave = null;
    } finally { window.location.reload = reload; }
    assert.equal(here.drafts(), 1);

    await open(editor.draw({ seo: { description: 'Theirs' } }));
    assert.equal(all('Banner', ({ title }) => title?.startsWith('unsaved.device')).length, 1);
    assert.equal(named(), '', 'all of it can go back');
    await press('unsaved.device.copy');
    assert.match(copied.plain, /page\.seo\.pageTitle\nMy title\n\npage\.seo\.metaDescription\nMine/);
    await press('unsaved.device.restore');
    await press('cms.listing.edit');
    assert.equal(one('TextField', ({ label }) => label === 'page.seo.metaDescription').value, 'Mine');
    assert.equal(all('Banner', ({ title }) => title?.startsWith('unsaved.device')).length, 0, 'and is not offered again');
  });
}

const PICTURE = { fileId: 'f1', url: 'https://a.example/soup.png', alt: 'Before' };
const byHand = {
  tags: {
    saved: ['kept'], theirs: ['theirs'], label: 'cms.tags.label', copy: /kept, mine/,
    type: () => act(() => one('TextField', ({ label }) => label === 'cms.tags.label').onChange('mine,')),
    shown: () => all('Tag').map(({ children }) => children).join(),
    mine: 'kept,mine', other: 'theirs',
  },
  image: {
    saved: PICTURE, theirs: { ...PICTURE, alt: 'Theirs' }, label: 'cms.image.title', copy: /Mine/,
    type: () => act(() => one('TextField', ({ label }) => label === 'cms.image.alt').onChange('Mine')),
    shown: () => one('TextField', ({ label }) => label === 'cms.image.alt').value,
    mine: 'Mine', other: 'Theirs',
  },
};
for (const [name, part] of Object.entries(byHand)) {
  const what = name === 'image' ? 'the alt text of the picture' : 'tags';
  const editor = EDITORS['BlogPostEditor.tsx'];
  const typeAndCrash = async () => {
    await open(editor.draw({ record: { [name]: part.saved } }));
    await part.type();
    await here.crash(leave);
    leave = null;
  };

  test(`BlogPostEditor.tsx: ${what} come back when a colleague saved something else`, async () => {
    await typeAndCrash();
    await open(editor.draw({ record: { [name]: part.saved, version: 2, title: 'Their title' } }));
    assert.equal(named(), '');
    await press('unsaved.device.restore');
    assert.equal(part.shown(), part.mine);
  });

  test(`BlogPostEditor.tsx: ${what} are named and copied when a colleague saved them`, async () => {
    await typeAndCrash();
    await open(editor.draw({ record: { [name]: part.theirs, version: 2 } }));
    assert.equal(part.shown(), part.other);
    assert.equal(buttons('unsaved.device.restore').length, 0);
    assert.ok(named().includes(part.label));
    await press('unsaved.device.copy');
    assert.ok(copied.plain.includes(part.label));
    assert.match(copied.plain, part.copy);
  });
}

for (const file of ['BlogPostEditor.tsx', 'PageEditor.tsx']) {
  const editor = EDITORS[file];
  const whole = { ...listing, canonicalUrl: '' };
  const old = { listing: { was: markOf(whole), now: { ...whole, description: 'Mine' } } };

  test(`${file}: text kept in the old form is still offered, and its description put back`, async () => {
    plant(editor, old);
    await open(editor.draw());
    assert.equal(named(), '');
    await press('unsaved.device.restore');
    await press('cms.listing.edit');
    assert.equal(one('TextField', ({ label }) => label === 'page.seo.metaDescription').value, 'Mine');
  });

  test(`${file}: text kept in the old form can be copied when the listing was saved since`, async () => {
    plant(editor, old);
    await open(editor.draw({ seo: { description: 'Theirs' } }));
    assert.equal(buttons('unsaved.device.restore').length, 0);
    assert.match(named(), /page\.seo\.metaDescription/);
    await press('unsaved.device.copy');
    assert.equal(copied.plain, 'Mine');
  });
}

test("a store's own field of any kind has words", () => {
  const { tellField } = source('lib/kept-words.ts');
  const say = (key) => key;
  const names = { entries: [], files: [{ id: 'f1', name: 'soup.png', url: '', alt: '', mimeType: '' }] };
  for (const [type, value, words] of [
    ['boolean', false, 'common.no'], ['number_integer', '12', '12'], ['rating', '4', '4'], ['list.single_line_text', ['a', 'b'], 'a, b'],
    ['link', { text: 'Shop', url: '/shop' }, 'Shop /shop'], ['file_reference', 'f1', 'soup.png'], ['file_reference', 'f2', 'f2'],
    ['date_time', '2026-01-02T10:00:00Z', 'at 2026-01-02T10:00:00Z'], ['rich_text', '<p>Hi</p>', '<p>Hi</p>'],
    ['weight', { value: '2', unit: 'kg' }, '2 kg'], ['json', { a: { b: 1 } }, '1'],
  ]) {
    const told = tellField(say, { name: 'Own', type }, 'custom.own', value, names, (iso) => `at ${iso}`);
    assert.equal(told.label, 'Own');
    assert.equal(told.text, words, type);
  }
});
