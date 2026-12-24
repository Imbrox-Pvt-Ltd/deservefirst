/**
 * Storefront · tests/entries.test.mjs
 * Entries of content types in a theme: by name, in a loop, by the page, and
 * how much one page may load. Rendered by the real engine over the loaders the
 * server uses, with a store that counts what it is asked.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { sealedFrom } from '../../../dist/storefront/application/surface-data.js';
import {
  articleDrop, contentLookup, contentTypeDrop, createDropContext, createLookupBudget, entryPageDrop, metaobjectsDrop,
} from '../../../dist/storefront/domain/drops/index.js';
import { confinePath, entryLoaders, referenceBudget } from '../../../dist/storefront/domain/index.js';
import { entryListing } from '../../../dist/storefront/application/entry-pages.js';
import { createThemeEngine, defaultContext, resolveColorSettings } from '../../../dist/storefront/engine/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';
import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

const settings = {
  hasPages: true, address: 'recipes', listTitle: null, order: 'newest', listTemplateSuffix: null,
  seoTitleKey: null, seoDescriptionKey: null, thumbnailKey: null, onStorefront: true, translatable: true,
};
const typeRow = (type, more = {}) => ({
  id: `t-${type}`, type, name: type, description: null, updatedAt: null,
  settings: { ...settings, ...more }, fields: [{ key: 'title', name: 'Title', type: 'single_line_text' }],
});
const field = (type, value) => ({ namespace: 'x', key: '', type, value });
const entry = (type, handle, fields = {}, more = {}) => ({
  id: `${type}-${handle}`, typeId: `t-${type}`, type, handle, name: `Name ${handle}`,
  fields: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { ...value, key }])),
  templateSuffix: null, publishedAt: new Date('2026-01-02T00:00:00Z'), updatedAt: null, url: `/pages/${type}/${handle}`, ...more,
});
const many = (type, count, fieldsAt = () => ({})) =>
  Array.from({ length: count }, (_, at) => entry(type, `n${at}`, { title: field('single_line_text_field', `T${at}`), ...fieldsAt(at) }));

function store(types, entries, more = {}) {
  const calls = [];
  const asked = (name, answer) => async (...args) => {
    calls.push([name, ...args]);
    return answer(...args);
  };
  const data = {
    contentTypeNamed: asked('type', (name) => types.find(({ type }) => type === name) ?? null),
    entryAt: asked('entry', (typeId, handle) => entries.find((one) => one.typeId === typeId && one.handle === handle) ?? null),
    entriesOf: asked('list', (typeId, { limit, offset }) => {
      const all = entries.filter((one) => one.typeId === typeId);
      return { entries: all.slice(offset, offset + limit), total: all.length };
    }),
    publishedEntries: asked('entries', (ids) => entries.filter(({ id }) => ids.includes(id))),
    libraryFiles: asked('files', (ids) => ids.map((id) => ({ id, name: id, src: `/f/${id}`, mimeType: 'image/png', alt: '', width: 1, height: 1 }))),
    ...more,
  };
  const budget = referenceBudget();
  const drops = createDropContext({
    currency: 'USD', locale: 'en', baseUrl: 'https://shop.example', rootPath: '/fr', load: entryLoaders(data, budget),
  });
  const lookups = createLookupBudget();
  const engine = createThemeEngine();
  return {
    calls, budget, drops,
    render: (template, { page = 1, ...scope } = {}) =>
      engine.render(template, { metaobjects: metaobjectsDrop(lookups, drops), request: { page, path: '/x' }, ...scope }),
  };
}

test('an entry is read by its type and its handle, both ways of writing it', async () => {
  const { render } = store([typeRow('recipe')], [entry('recipe', 'apple-pie', { title: field('single_line_text_field', 'Pie') })]);
  assert.equal(
    await render("{{ metaobjects.recipe.apple-pie.title }}|{{ metaobjects['recipe']['apple-pie'].title.value }}|{{ metaobjects.recipe.apple-pie.system.url }}|{{ metaobjects.recipe.apple-pie }}"),
    'Pie|Pie|/fr/pages/recipe/apple-pie|Name apple-pie',
  );
});

test('a type or an entry a visitor may not see is nothing', async () => {
  const { render } = store([typeRow('recipe')], []);
  assert.equal(
    await render("[{{ metaobjects.recipe.draft }}{{ metaobjects.closed.x.title.value }}{% for e in metaobjects.closed.values %}x{% endfor %}{% if metaobjects.recipe.draft %}seen{% endif %}{% if metaobjects.closed %}seen{% endif %}{{ metaobjects.recipe.values_count }}]"),
    '[0]',
  );
});

test('names the language owns lead nowhere', async () => {
  const { render, calls } = store([typeRow('recipe')], []);
  assert.equal(await render('[{{ metaobjects.constructor }}{{ metaobjects.__proto__ }}{{ metaobjects["a b/../c"] }}]'), '[]');
  assert.deepEqual(calls, []);
});

test('a loop gives fifty, and the merchant is told only when a theme reads to the end', async () => {
  const entries = many('recipe', 60);
  const loop = store([typeRow('recipe')], entries);
  assert.equal(await loop.render('{% for e in metaobjects.recipe.values %}.{% endfor %}{{ metaobjects.recipe.values_count }}'), `${'.'.repeat(50)}60`);
  assert.deepEqual([...loop.budget.cut], ['unpaged']);

  const few = store([typeRow('recipe')], entries);
  assert.equal(await few.render('{% for e in metaobjects.recipe.values limit: 3 %}.{% endfor %}'), '...');
  assert.equal(few.budget.cut.size, 0);
});

test('paging reads one page, a hundred at most, and past the end shows the last', async () => {
  const { render, calls, budget } = store([typeRow('recipe')], many('recipe', 230));
  const list = (by) => `{% paginate metaobjects.recipe.values by ${by} %}{{ metaobjects.recipe.values.size }} {{ metaobjects.recipe.values.first.title.value }} {{ paginate.pages }} {{ paginate.items }} {{ paginate.current_page }}{% endpaginate %}`;
  assert.equal(await render(list(24), { page: 2 }), '24 T24 10 230 2');
  assert.deepEqual(calls.filter(([name]) => name === 'list').map(([, , slice]) => [slice.limit, slice.offset]), [[24, 24]]);
  assert.equal(await render(list(250)), '100 T0 3 230 1');
  assert.equal(await render(list(100), { page: 9999 }), '30 T200 3 230 3');
  assert.equal(budget.cut.size, 0);
});

test('a type named in brackets is paged like one named with a dot', async () => {
  const { render } = store([typeRow('recipe')], many('recipe', 230));
  for (const name of ["metaobjects['recipe'].values", 'metaobjects["recipe"].values', 'metaobjects[kind].values', "metaobjects.recipe['values']"]) {
    assert.equal(
      await render(`{% assign kind = 'recipe' %}{% paginate ${name} by 24 %}{{ metaobjects.recipe.values.size }} {{ ${name}.first.title.value }} {{ paginate.pages }}{% endpaginate %}`, { page: 2 }),
      '24 T24 10', name,
    );
  }
  // Whatever is not a list pages as an empty one.
  for (const name of ['metaobjects[nothing].values', "metaobjects['recipe", '[1]', 'metaobjects.recipe.nope.values']) {
    assert.equal(await render(`{% paginate ${name} by 24 %}{{ paginate.items }}{% endpaginate %}`), '0', name);
  }
});

test('inside paginate the other names of a lookup still answer', async () => {
  const { render, drops } = store([typeRow('recipe'), typeRow('author')], [...many('recipe', 5), entry('author', 'ann')]);
  assert.equal(
    await render('{% paginate metaobjects.recipe.values by 2 %}{{ metaobjects.recipe.values.size }}{{ metaobjects.recipe.n4 }}{{ metaobjects.author.ann }}{% endpaginate %}'),
    '2Name n4Name ann',
  );
  const blogs = contentLookup({
    kind: 'blog', load: async (handle) => ({ handle }), factory: (row) => ({ title: row.handle, articles: ['a', 'b', 'c'] }), budget: createLookupBudget(),
  }, drops);
  assert.equal(
    await render('{% paginate blogs.news.articles by 2 %}{{ blogs.news.articles.size }}{{ blogs.other.title }}{% endpaginate %}', { blogs }),
    '2other',
  );
});

test('the list page of a type reads its own entries the same way', async () => {
  const type = typeRow('recipe', { listTitle: 'All recipes' });
  const { render, drops, calls } = store([type], many('recipe', 30));
  assert.equal(
    await render(
      '{{ content_type.title }}|{{ content_type.url }}|{{ content_type.entries_count }}|{{ content_type.fields.first.name }}|'
        + '{% paginate content_type.entries by 12 %}{{ content_type.entries.size }}{{ content_type.name }}{% endpaginate %}',
      { content_type: contentTypeDrop(type, drops), page: 3 },
    ),
    'All recipes|/fr/pages/recipes|30|Title|6recipe',
  );
  assert.ok(calls.length <= 2, `${calls.length} reads`);
});

test('what entries of one loop point at is read together, at every depth', async () => {
  const entries = [
    ...many('recipe', 40, (at) => ({ author: field('metaobject_reference', `author-n${at}`), photo: field('file_reference', `pic${at}`) })),
    ...many('author', 40, (at) => ({ city: field('metaobject_reference', `city-n${at}`) })),
    ...many('city', 40),
  ];
  const { render, calls, budget } = store([typeRow('recipe')], entries);
  const out = await render('{% for r in metaobjects.recipe.values %}{{ r.author.value.city.value.title.value }}{{ r.photo.value.src }},{% endfor %}');
  assert.equal(out.split(',').length, 41);
  assert.match(out, /^T0\/f\/pic0,T1\/f\/pic1,/);
  assert.deepEqual(calls.map(([name]) => name), ['type', 'list', 'entries', 'entries', 'files']);
  assert.equal(budget.left, 256 - 160);
});

test('a page stops at its allowance and says so', async () => {
  const entries = [
    ...many('recipe', 50, (at) => ({ all: field('list.metaobject_reference', Array.from({ length: 20 }, (_, n) => `tag-n${at * 20 + n}`)) })),
    ...many('tag', 1000),
  ];
  const { render, calls, budget } = store([typeRow('recipe')], entries);
  const out = await render('{% for r in metaobjects.recipe.values %}{% for t in r.all.value %}.{% endfor %}{% endfor %}');
  assert.equal(out.length, 256 - 50);
  assert.deepEqual([...budget.cut], ['perPage']);
  assert.ok(calls.length <= 20, `${calls.length} reads`);
  const rows = calls.filter(([name]) => name === 'entries').reduce((sum, [, ids]) => sum + ids.length, 0);
  assert.ok(rows <= 256 * 4, `${rows} rows`);
});

test('entries by handle stop at twenty', async () => {
  const { render, budget, calls } = store([typeRow('recipe')], many('recipe', 30));
  const names = Array.from({ length: 25 }, (_, at) => `n${at}`).join(',');
  const out = await render(`{% assign names = '${names}' | split: ',' %}{% for n in names %}{% if metaobjects.recipe[n] %}.{% endif %}{% endfor %}`);
  assert.equal(out, '.'.repeat(20));
  assert.deepEqual([...budget.cut], ['named']);
  assert.equal(calls.filter(([name]) => name === 'entry').length, 20);
});

test('levels are counted from the entry the page is about', async () => {
  const loop = entry('recipe', 'a', { next: field('metaobject_reference', 'recipe-a') });
  const { render, drops, budget } = store([], [loop]);
  const steps = (n) => `{% if metaobject${'.next.value'.repeat(n)} %}yes{% else %}no{% endif %}`;
  assert.equal(await render(steps(3), { metaobject: entryPageDrop(loop, drops) }), 'yes');
  assert.equal(budget.cut.size, 0);
  assert.equal(await render(steps(4), { metaobject: entryPageDrop(loop, drops) }), 'no');
  assert.deepEqual([...budget.cut], ['depth']);
});

test('a post reached through an entry does not start the levels again', async () => {
  const loop = entry('recipe', 'a', { post: field('article_reference', 'p') });
  const { drops, render } = store([], [loop], {
    referencedArticles: async () => [{ id: 'p', blogId: 'b', handle: 'post', title: 'Post' }],
  });
  drops.load.metafieldsOf = async () => ({ custom: { back: { namespace: 'custom', key: 'back', type: 'metaobject_reference', value: 'recipe-a' } } });
  const around = '.post.value.metafields.custom.back.value';
  assert.equal(await render(`{{ metaobject${around} }}`, { metaobject: entryPageDrop(loop, drops) }), 'Name a');
  assert.equal(await render(`[{{ metaobject${around}${around} }}]`, { metaobject: entryPageDrop(loop, drops) }), '[]');
});

test('the newer kinds of value', async () => {
  const hostile = '<b onclick=x>"';
  const one = entry('recipe', 'a', {
    stars: field('rating', { value: '4.5', scale_min: '1', scale_max: '5' }),
    more: field('link', { text: hostile, url: 'https://x.example/?a=1&b=2' }),
    bad: field('link', { text: 'x', url: 'javascript:alert(1)' }),
    away: field('link', { text: '', url: '//evil.example' }),
    out: field('url', '//evil.example'),
    bare: field('link', { text: '', url: '/about' }),
    // The first was stored before times said their zone.
    old: field('date_time', '2026-06-30T22:30:00'),
    at: field('date_time', '2026-06-30T22:30:00.000Z'),
    ink: field('color', '#ff0000'),
    odd: field('color', 'red;} body{'),
    items: field('list.single_line_text_field', ['Flour', hostile]),
    links: field('list.link', [{ text: 'x', url: 'javascript:alert(1)' }, { text: 'Ok', url: '/a' }]),
    page: field('page_reference', 'pg'),
    mixed: field('list.mixed_reference', [{ kind: 'page', id: 'pg' }, { kind: 'entry', id: 'author-ann' }, { kind: 'constructor', id: 'x' }]),
  });
  const { render, drops } = store([], [one, entry('author', 'ann')], { referencedPages: async () => [{ id: 'pg', handle: 'about', title: hostile }] });
  const show = (template) => render(template, { metaobject: entryPageDrop(one, drops) });
  const safe = '&lt;b onclick=x&gt;&quot;';
  assert.equal(await show('{{ metaobject.stars.value.rating }}/{{ metaobject.stars.value.scale_max }} {{ metaobject.stars.value }} {{ metaobject.stars | metafield_tag }} {{ metaobject.stars | metafield_text }}'), '4.5/5 4.5 <span class="metafield-rating">4.5</span> 4.5');
  assert.equal(await show('{{ metaobject.more | metafield_tag }}'), `<a href="https://x.example/?a=1&amp;b=2" class="metafield-link">${safe}</a>`);
  assert.equal(await show('[{{ metaobject.bad.value.url }}{{ metaobject.bad | metafield_tag }}{{ metaobject.odd | metafield_tag }}]'), '[]');
  assert.equal(await show('[{{ metaobject.away.value.url }}{{ metaobject.away | metafield_tag }}{{ metaobject.out.value }}{{ metaobject.out | metafield_tag }}]'), '[]');
  assert.equal(await show('{{ metaobject.bare | metafield_tag }}'), '<a href="/about" class="metafield-link">/about</a>');
  const paris = entryPageDrop(one, { ...drops, timeZone: 'Europe/Paris' });
  assert.equal(await render('{{ metaobject.old.value }} {{ metaobject.at.value }}', { metaobject: paris }), '2026-07-01T00:30:00+02:00 2026-07-01T00:30:00+02:00');
  assert.equal(await show('{{ metaobject.ink.value }} {{ metaobject.ink.value.red }}'), '#ff0000 255');
  assert.equal(await show('{{ metaobject.items.value.count }} {{ metaobject.items | metafield_tag }}'), `2 <ul class="metafield-single_line_text_field-array"><li class="metafield-single_line_text_field">Flour</li><li class="metafield-single_line_text_field">${safe}</li></ul>`);
  assert.equal(await show('{{ metaobject.links | metafield_tag }}'), '<ul class="metafield-link-array"><li class="metafield-link"><a href="/a" class="metafield-link">Ok</a></li></ul>');
  assert.equal(await show('{{ metaobject.page | metafield_tag }}'), `<a href="/fr/pages/about" class="metafield-page_reference">${safe}</a>`);
  assert.equal(await show('{{ metaobject.mixed | metafield_tag }}'), `<ul class="metafield-mixed_reference-array"><li class="metafield-mixed_reference"><a href="/fr/pages/about" class="metafield-mixed_reference">${safe}</a></li><li class="metafield-mixed_reference"><a href="/fr/pages/author/ann" class="metafield-mixed_reference">Name ann</a></li></ul>`);
});

test('a page without content reads no type and no entry', async () => {
  const everything = new Proxy({}, { get: () => async () => { throw new Error('read'); } });
  const { data } = sealedFrom({ data: everything });
  for (const [name, args] of [['contentTypeAt', ['a']], ['contentTypeNamed', ['a']], ['entryAt', ['a', 'b']]]) {
    assert.equal(await data[name](...args), null, name);
  }
  assert.deepEqual(await data.entriesOf('a', { order: 'newest', limit: 1, offset: 0 }), { entries: [], total: 0 });
  for (const name of ['publishedEntries', 'referencedPages', 'referencedArticles', 'referencedBlogs']) {
    assert.deepEqual(await data[name](['a']), [], name);
  }
});

test('pages, posts and blogs that a field names are this store’s and published', async () => {
  for (const [name, rules] of [
    ['referencedPages', [/`status` = \?/, /`deleted_at` IS NULL/]],
    ['referencedArticles', [/`status` = \?/, /`published_at` <= /, /`deleted_at` IS NULL/]],
    ['referencedBlogs', [/`deleted_at` IS NULL/]],
  ]) {
    const { seen, executor } = guardedRecorder([]);
    const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect, undefined, () => '');
    await withRequestContext(storefrontContext('store_1'), () => data[name](['x']));
    for (const rule of [/`store_id` = \?/, ...rules]) assert.match(seen[0].sql, rule, name);
    assert.ok(seen[0].parameters.includes('store_1'));
  }
});

test('a theme may keep templates in a folder for entries, and in no other', async () => {
  for (const path of ['templates/metaobject/recipe.json', 'templates/metaobject/recipe.wide.liquid', 'templates/metaobject-list/recipe.json']) {
    assert.equal(confinePath(path), path);
    assert.equal(await new InMemoryThemeSource({ [path]: '{}' }).exists(path), true);
  }
  for (const path of [
    'templates/metaobject/a/b.json', 'templates/other/recipe.json', 'sections/metaobject/x.liquid',
    'templates/metaobject/../../x.json', 'templates/metaobject/', 'templates/metaobject/.x', 'templates/metaobject/%2e%2e/x.json',
  ]) {
    assert.throws(() => confinePath(path), undefined, path);
  }
});

test('a colour setting has parts, and still prints as the colour', async () => {
  const settings = resolveColorSettings({ menu_color: '#ff000080' });
  assert.equal(
    await createThemeEngine().render('{{ settings.menu_color }} {{ settings.menu_color.red }} {{ settings.menu_color.rgb }}{% if settings.menu_color.alpha == 0 %} clear{% endif %}', { settings }),
    '#ff000080 255 255, 0, 0',
  );
});

test('a field prints as the reference documents it, dates in the language of the page', async () => {
  const one = entry('recipe', 'a', {
    day: field('date', '2040-01-01'),
    at: field('date_time', '2022-06-22T13:00:00.000Z'),
    note: field('multi_line_text_field', 'One <b>\nTwo'),
    body: field('rich_text_field', '<p>Hi</p>'),
    many: field('number_integer', 3),
    tips: field('list.single_line_text_field', ['A', 'B']),
    odd: field('date', 'soon'),
  });
  const { render, drops } = store([], [one]);
  const show = (template) => render(template, { metaobject: entryPageDrop(one, drops) });
  assert.equal(await show('{{ metaobject.day | metafield_tag }}'), '<time datetime="2040-01-01" class="metafield-date">January 1, 2040</time>');
  const french = createThemeEngine(defaultContext({ locale: 'fr-FR' }));
  assert.equal(await french.render('{{ day | metafield_tag }}', { day: { type: 'date', value: '2040-01-01' } }), '<time datetime="2040-01-01" class="metafield-date">1 janvier 2040</time>');
  assert.match(await show('{{ metaobject.at | metafield_tag }}'), /^<time datetime="2022-06-22T13:00:00[^"]*" class="metafield-date_time">Jun 22, 2022, 1:00 pm<\/time>$/);
  assert.equal(await show('{{ metaobject.odd | metafield_tag }}'), '<time datetime="soon" class="metafield-date">soon</time>');
  assert.equal(await show('{{ metaobject.note | metafield_tag }}'), '<span class="metafield-multi_line_text_field">One &lt;b&gt;<br />\nTwo</span>');
  assert.equal(await show('{{ metaobject.body | metafield_tag }}'), '<div class="metafield-rich_text_field"><p>Hi</p></div>');
  assert.equal(await show('{{ metaobject.many | metafield_tag }}'), '<span class="metafield-number_integer">3</span>');
  const item = (words) => `<li class="metafield-single_line_text_field">${words}</li>`;
  assert.equal(await show("{{ metaobject.tips | metafield_tag: list_format: 'ordered' }}"), `<ol class="metafield-single_line_text_field-array">${item('A')}${item('B')}</ol>`);
});

test('words in angle brackets stay, and are never markup', async () => {
  const typed = 'c <cream> <script>1</script> d';
  const one = entry('recipe', 'a', {
    line: field('single_line_text_field', typed), lines: field('multi_line_text_field', typed),
    items: field('list.single_line_text_field', [typed, 'x']), plain: field('single_line_text_field', 'Salt & pepper'),
  });
  const { render, drops } = store([], [one]);
  const show = (template) => render(template, { metaobject: entryPageDrop(one, drops) });
  const safe = 'c &lt;cream&gt; &lt;script&gt;1&lt;/script&gt; d';
  for (const key of ['line', 'lines']) {
    assert.equal(await show(`{{ metaobject.${key} | metafield_text }}`), safe);
    assert.equal(await show(`{{ metaobject.${key} | metafield_text | escape }}`), safe);
  }
  assert.equal(await show('{{ metaobject.items | metafield_text }}'), `${safe}, x`);
  assert.equal(await show('{{ metaobject.plain | metafield_text }}'), 'Salt & pepper');
  const listing = entryListing({ ...typeRow('recipe'), settings: { seoTitleKey: 'line', seoDescriptionKey: 'lines' }, fields: [] }, one);
  assert.deepEqual(listing, { title: typed, description: typed });
});
