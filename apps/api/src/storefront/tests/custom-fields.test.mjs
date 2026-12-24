/**
 * Storefront · tests/custom-fields.test.mjs
 * The store's own fields in a theme: what they give, and what they never give.
 *
 * Rendered by the real engine over the real loaders, and the reads go through
 * the guard the server runs, so what is hidden is hidden by the query.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { mysqlDialect } from '../../../dist/core/list-engine/dialect.js';
import { storefrontContext, withRequestContext } from '../../../dist/core/tenant-context/index.js';
import { articleDrop, blogDrop, createDropContext, pageDrop } from '../../../dist/storefront/domain/drops/index.js';
import { FOLLOWED_REFERENCES, followReferences, referenceBudget } from '../../../dist/storefront/domain/followed-references.js';
import { createThemeEngine } from '../../../dist/storefront/engine/index.js';
import { SqlStorefrontData } from '../../../dist/storefront/infrastructure/sql-storefront-data.js';
import { guardedRecorder } from './support/guarded-recorder.mjs';

const engine = createThemeEngine();
const field = (type, value, key = 'x') => ({ namespace: 'custom', key, type, value });
const entry = (id, fields, more = {}) => ({ id, handle: `${id}-handle`, type: 'person', name: `Name of ${id}`, fields, ...more });

/** Entries and files a visitor may see; anything else is simply not returned. */
function context(fields, { entries = [], files = [] } = {}) {
  const asked = [];
  const budget = referenceBudget();
  const batches = [];
  const from = (rows) => async (ids) => {
    batches.push(ids.length);
    asked.push(...ids);
    return rows.filter(({ id }) => ids.includes(id));
  };
  return {
    asked,
    batches,
    budget,
    drops: createDropContext({
      currency: 'USD', locale: 'en', baseUrl: 'https://shop.example',
      load: {
        metafieldsOf: async (owner) => ({ custom: Object.fromEntries(Object.entries(fields).map(([key, value]) => [key, { ...value, key }])), owner: { is: field('single_line_text_field', owner) } }),
        publishedEntries: followReferences(from(entries), budget),
        libraryFiles: followReferences(from(files), budget),
        referenceBudget: () => budget,
      },
    }),
  };
}

const row = { id: 'r1', handle: 'r', title: 'R', blogId: 'b1' };
const render = (template, fields, more) =>
  engine.render(template, { article: articleDrop(row, context(fields, more).drops) });

test('posts, pages and blogs each read their own fields', async () => {
  for (const [name, drop, owner] of [['article', articleDrop, 'Article'], ['page', pageDrop, 'Page'], ['blog', blogDrop, 'Blog']]) {
    const { drops } = context({});
    assert.equal(await engine.render(`{{ ${name}.metafields.owner.is.value }}`, { [name]: drop(row, drops) }), owner);
  }
});

test('a value has the kind its field was given', async () => {
  const fields = { on: field('boolean', false), many: field('number_integer', 12), text: field('single_line_text_field', '007') };
  assert.equal(
    await render(
      '{% if article.metafields.custom.on.value %}yes{% else %}no{% endif %} '
        + '{{ article.metafields.custom.many.value | plus: 1 }} {{ article.metafields.custom.text.value }} '
        + '{{ article.metafields.custom.text.type }} {{ article.metafields.custom.text.list? }}',
      fields,
    ),
    'no 13 007 single_line_text_field false',
  );
});

test('text is escaped by the filter whatever it holds', async () => {
  const out = await render('{{ article.metafields.custom.x | metafield_tag }}', {
    x: field('single_line_text_field', '<img src=x onerror=alert(1)>'),
  });
  assert.equal(out.includes('<img'), false);
});

test('a field that points at an entry gives the entry, and its fields', async () => {
  const ann = entry('ann', { full_name: field('single_line_text_field', 'Ann <b>'), boss: field('metaobject_reference', 'bob') });
  const bob = entry('bob', { full_name: field('single_line_text_field', 'Bob') });
  const out = await render(
    '{% assign a = article.metafields.custom.x.value %}{{ a.full_name.value }}|{{ a.system.handle }}|{{ a.system.type }}|{{ a.boss.value.full_name.value }}|'
      + '{{ article.metafields.custom.x | metafield_tag }}',
    { x: field('metaobject_reference', 'ann') },
    { entries: [ann, bob] },
  );
  assert.equal(out, 'Ann <b>|ann-handle|person|Bob|<span class="metafield-metaobject_reference">Name of ann</span>');
});

test('an entry that may not be shown leaves no trace', async () => {
  const out = await render(
    '[{{ article.metafields.custom.x.value }}{{ article.metafields.custom.x | metafield_tag }}{% if article.metafields.custom.x.value %}seen{% endif %}'
      + '{{ article.metafields.custom.x.empty }}]',
    { x: field('metaobject_reference', 'draft-entry') },
  );
  assert.equal(out, '[true]');
});

test('a list loops over those that may be shown, in order, and counts them', async () => {
  const people = ['ann', 'bob'].map((id) => entry(id, { full_name: field('single_line_text_field', id) }));
  const out = await render(
    '{% for p in article.metafields.custom.x.value %}{{ p.full_name.value }},{% endfor %}{{ article.metafields.custom.x.value.count }} {{ article.metafields.custom.x.list? }} '
      + '{{ article.metafields.custom.x | metafield_tag }}',
    { x: field('list.metaobject_reference', ['bob', 'hidden', 'ann']) },
    { entries: people },
  );
  assert.equal(out, 'bob,ann,2 true <ul class="metafield-metaobject_reference-array"><li class="metafield-metaobject_reference">Name of bob</li><li class="metafield-metaobject_reference">Name of ann</li></ul>');
});

test('a file is a picture or a link', async () => {
  const files = [
    { id: 'pic', name: 'a.png', src: '/files/a.png', mimeType: 'image/png', alt: 'A "cat"', width: 10, height: 5 },
    { id: 'pdf', name: 'a.pdf', src: '/files/a.pdf', mimeType: 'application/pdf', alt: '', width: null, height: null },
  ];
  assert.equal(
    await render('{{ article.metafields.custom.x.value.width }} {{ article.metafields.custom.x | metafield_tag }}', { x: field('file_reference', 'pic') }, { files }),
    '10 <img src="/files/a.png" alt="A &quot;cat&quot;" width="10" height="5" loading="lazy" class="metafield-file_reference">',
  );
  assert.equal(
    await render('{{ article.metafields.custom.x | metafield_tag }}', { x: field('file_reference', 'pdf') }, { files }),
    '<a href="/files/a.pdf" class="metafield-file_reference">a.pdf</a>',
  );
  assert.equal(await render('[{{ article.metafields.custom.x | metafield_tag }}]', { x: field('file_reference', 'gone') }, { files }), '[]');
});

test('entries that point at each other are followed only so far', async () => {
  const loop = entry('ann', { next: field('metaobject_reference', 'ann') });
  const steps = (n) => `{% if article.metafields.custom.x.value${'.next.value'.repeat(n - 1)} %}yes{% else %}no{% endif %}`;
  const fields = { x: field('metaobject_reference', 'ann') };
  assert.equal(await render(steps(FOLLOWED_REFERENCES.depth), fields, { entries: [loop] }), 'yes');
  assert.equal(await render(steps(FOLLOWED_REFERENCES.depth + 1), fields, { entries: [loop] }), 'no');
});

test('lists of entries inside lists of entries end where the page does, and the rest of it is there', async () => {
  const ids = Array.from({ length: 120 }, (_, at) => `e${at}`);
  // As large as a type may be: an entry met again must not be made again.
  const wide = Object.fromEntries(Array.from({ length: 39 }, (_, at) => [`t${at}`, field('single_line_text_field', 'words')]));
  const entries = ids.map((id) => entry(id, { ...wide, kin: field('list.metaobject_reference', ids, 'kin') }));
  const nested = (levels) => {
    const names = Array.from({ length: levels }, (_, at) => `x${at}`);
    return names.map((name, at) => `{% for ${name} in ${at === 0 ? 'article.metafields.custom.x' : `x${at - 1}.kin`}.value %}`).join('')
      + `.${'{% endfor %}'.repeat(levels)}`;
  };
  const page = async (levels) => {
    const { drops, budget, batches } = context({ x: field('list.metaobject_reference', ids) }, { entries });
    const out = await engine.render(`top ${nested(levels)} end`, { article: articleDrop(row, drops) });
    assert.match(out, /^top [.]* end$/);
    assert.deepEqual(batches, [120], 'all of them read at once, and once');
    return { shown: out.length - 'top  end'.length, cut: [...budget.cut] };
  };
  assert.deepEqual(await page(1), { shown: 120, cut: [] });
  assert.deepEqual(await page(2), { shown: 120 * 120, cut: [] });
  const three = await page(3);
  assert.deepEqual(three.cut, ['shown'], 'the editor is told which limit it was');
  assert.ok(three.shown > 19_000 && three.shown <= FOLLOWED_REFERENCES.shown, String(three.shown));
  assert.ok((await page(6)).cut.includes('shown'));
});

test('a page loads so many references and no more, each of them once', async () => {
  const seen = [];
  const budget = referenceBudget();
  const follow = followReferences(async (ids) => {
    seen.push(...ids);
    return ids.map((id) => ({ id }));
  }, budget);
  const ids = Array.from({ length: FOLLOWED_REFERENCES.perPage + 50 }, (_, at) => `e${at}`);
  await follow(ids.slice(0, FOLLOWED_REFERENCES.perPage));
  assert.equal(budget.cut.size, 0, 'exactly full leaves nothing out');
  assert.equal((await follow(ids)).length, FOLLOWED_REFERENCES.perPage);
  assert.deepEqual([...budget.cut], ['perPage']);
  assert.equal((await follow(['e0', 'e1', 'late'])).length, 2);
  assert.equal(seen.length, FOLLOWED_REFERENCES.perPage);
});

const read = (rows, run) => {
  const { seen, executor } = guardedRecorder(rows);
  const data = new SqlStorefrontData(executor, 'stores.example', mysqlDialect, undefined, (store, key) => `/files/${store}/${key}`);
  return withRequestContext(storefrontContext('store_1'), () => run(data)).then((value) => ({ value, ...seen[0] }));
};

test('only a published entry of a live type in this store can be read', async () => {
  const { sql, parameters, value } = await read(
    [{
      id: 'e1', handle: 'ann', type: 'person', display_name_key: 'name',
      entry_values: JSON.stringify({ name: 'Ann', bio: '<p>Hi<script>x()</script></p>', site: 'javascript:alert(1)' }),
      entry_fields: JSON.stringify([{ key: 'name', type: 'single_line_text' }, { key: 'bio', type: 'rich_text' }, { key: 'site', type: 'url' }, { key: 'age', type: 'integer' }]),
    }],
    (data) => data.publishedEntries(['e1']),
  );
  for (const rule of [/`?e`?\.`store_id` = \?/, /`e`\.`status` = \?/, /`e`\.`deleted_at` IS NULL/, /`d`\.`deleted_at` IS NULL/, /`d`\.`store_id` = `e`\.`store_id`/]) {
    assert.match(sql, rule);
  }
  assert.ok(parameters.includes('store_1') && parameters.includes('published'));
  const { fields, name } = value[0];
  assert.equal(name, 'Ann');
  assert.equal(fields.bio.value.includes('script'), false);
  assert.equal(fields.site.value, '');
  assert.equal(fields.age.value, null);
});

test('a file is read from this store’s library only', async () => {
  const { sql, value } = await read(
    [{ id: 'f1', name: 'a.png', alt: null, mime_type: 'image/png', width: 1, height: 1, storage_key: 'files/f1/a.png', content_version: null }],
    (data) => data.libraryFiles(['f1']),
  );
  assert.match(sql, /`store_id` = \?/);
  assert.match(sql, /`deleted_at` IS NULL/);
  assert.equal(value[0].src, '/files/store_1/files/f1/a.png');
});

test('a value left by a deleted definition of the same name is not read as the new one', async () => {
  const { sql } = await read([], (data) => data.metafieldsOf('Article', 'p1'));
  assert.match(sql, /`m`\.`definition_id` IS NULL\) OR \(`m`\.`definition_id` = `d`\.`id`\)/);
});
