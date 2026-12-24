/**
 * Storefront · tests/theme-escaping.test.mjs
 * Both first-party themes, given hostile text in every field a person can fill.
 *
 * A title is typed by staff, a search term by anybody, and a theme prints both.
 * Two halves: every page is rendered and searched for text that escaped its
 * place, and every output in every file is held to a list, so a branch no page
 * here reaches cannot hide one.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { linkDrop, lintTemplate } from '../../../dist/storefront/domain/index.js';
import { applyEdit } from '../../../dist/storefront/domain/editor.js';
import { createThemeEngine, defaultContext } from '../../../dist/storefront/engine/index.js';
import { FilesystemThemeSource, InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const TOOLS = join(import.meta.dirname, '../../../../../tools/platform-cli');

/** Breaks out of text, of either kind of quote, and of a script or style block. */
const evil = (field) => `${field}"'></title></style></script><img src=x onerror=${field}>`;
/** What any of it looks like when it was printed without escaping. */
const LEAK = /<img src=x onerror=(\w+)|(\w+)"'>/;

const files = (dir, at = '') =>
  readdirSync(join(dir, at), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? files(dir, join(at, entry.name)) : [join(at, entry.name)],
  );

/** The theme with hostile words in every setting that takes words. */
function hostileTheme(name) {
  const root = join(TOOLS, name);
  const contents = Object.fromEntries(
    files(root)
      .filter((path) => /\.(liquid|json|css|js)$/.test(path))
      .map((path) => [path, readFileSync(join(root, path), 'utf8')]),
  );
  const schemas = Object.fromEntries(
    Object.entries(contents)
      .filter(([path]) => path.startsWith('sections/') && path.endsWith('.liquid'))
      .map(([path, text]) => [
        path.slice('sections/'.length, -'.liquid'.length),
        JSON.parse(/\{%-?\s*schema\s*-?%\}([\s\S]*?)\{%-?\s*endschema/.exec(text)?.[1] ?? '{}'),
      ]),
  );
  const fill = (settings = [], current = {}) => ({
    ...current,
    ...Object.fromEntries(
      settings
        .filter((setting) => ['text', 'textarea', 'url', 'image_picker'].includes(setting.type))
        .map((setting) => [
          setting.id,
          setting.type === 'url' ? `/x${evil(setting.id)}` : evil(setting.id),
        ]),
    ),
  });
  for (const path of Object.keys(contents)) {
    if (!/^(templates|sections)\/.*\.json$/.test(path)) continue;
    const document = JSON.parse(contents[path]);
    for (const section of Object.values(document.sections ?? {})) {
      const schema = schemas[section.type] ?? {};
      section.settings = fill(schema.settings, section.settings);
      for (const block of Object.values(section.blocks ?? {})) {
        block.settings = fill(schema.blocks?.find((entry) => entry.type === block.type)?.settings, block.settings);
      }
    }
    contents[path] = JSON.stringify(document);
  }
  return new InMemoryThemeSource(contents);
}

const at = '2026-01-02T03:04:05Z';
const blog = { id: 'b', handle: 'news', title: evil('blog'), commentPolicy: 'moderated' };
const article = (id) => ({
  id, blogId: 'b', handle: id, title: evil(`post_${id}`), author: evil('author'), excerpt: evil('excerpt'),
  body: '<p>Rich body</p>', tags: [evil('tag')], imageId: 'i', publishedAt: at, createdAt: at, updatedAt: at,
});
const product = {
  id: 'p', handle: 'thing', title: evil('product'), vendor: evil('vendor'), productType: evil('type'),
  description: '<p>Rich description</p>', priceAmountMinor: '4500', inventoryQuantity: 3,
};
const collection = { id: 'c', handle: 'all-things', title: evil('collection'), description: '<p>Rich</p>' };
const posts = Array.from({ length: 30 }, (_, index) => article(`a${index}`));
const policy = (name) => ({ id: name, handle: name, title: evil(name), body: '<p>Policy</p>' });

function siteWith(theme) {
  const store = {
    storeId: 'store_1',
    theme,
    themeVersion: 'v_1',
    data: {
      shop: async () => ({
        id: 's', name: evil('shop'), description: evil('about'), handle: 's', domain: 'shop.test',
        currency: 'USD', enabledLocales: ['en', 'fr'], defaultLocale: 'en',
      }),
      settings: async () => ({}),
      productCount: async () => 1,
      collectionCount: async () => 1,
      productByHandle: async (handle) => (handle === 'thing' ? product : null),
      collectionByHandle: async (handle) => (handle === 'all-things' ? collection : null),
      allCollections: async () => [collection],
      pageByHandle: async (handle) =>
        handle === 'about' || handle === 'contact'
          ? { id: handle, handle, title: evil('page'), body: '<p>Rich body</p>', templateSuffix: handle === 'contact' ? 'contact' : null, publishedAt: at }
          : null,
      blogByHandle: async () => blog,
      articleByHandle: async (_blog, handle) => posts.find((post) => post.handle === handle) ?? null,
      articlesOfBlog: () => posts,
      articleCountOfBlog: () => posts.length,
      blogOfArticle: () => blog,
      adjacentArticles: async () => ({ previous: posts[0], next: posts[2] }),
      tagsOfBlog: () => [evil('tag')],
      variantsOfProduct: () => [{ id: 'v1', productId: 'p', title: evil('variant'), priceAmountMinor: '4500', inventoryQuantity: 3 }],
      imagesOfProduct: () => [],
      productsOfCollection: () => [product],
      productCountOfCollection: () => 1,
      policies: async () => ({ privacy_policy: policy('privacy'), terms_of_service: policy('terms') }),
      image: (id) => (id === 'i' ? { id: 'i', url: 'https://cdn.test/a.jpg', alt: evil('alt'), width: 1600, height: 900 } : null),
      search: async (terms) => ({
        terms, results: [{ type: 'article', row: posts[0] }, { type: 'product', row: product }], count: 2,
        products: [product], articles: [posts[0]], pages: [], total: 2,
      }),
      redirects: async () => [],
    },
  };
  const handler = new StorefrontHandler({ resolve: async () => store });
  return {
    store,
    get: (path, query = '') => handler.handle({ host: 'shop.test', path, query, method: 'GET' }),
    post: (path, form) =>
      handler.handle({ host: 'shop.test', path, query: '', method: 'POST', origin: 'https://shop.test', form }),
  };
}

const PAGES = [
  ['/'], ['/blogs/news'], ['/blogs/news', 'page=2'], ['/blogs/news/a1'], ['/pages/about'], ['/pages/contact'],
  ['/search'], ['/search', `q=${encodeURIComponent(evil('terms'))}`], ['/collections'], ['/collections/all-things'],
  ['/products/thing'], ['/cart'], [`/no/${encodeURIComponent(evil('address'))}`], [`/no/${evil('raw_address')}`],
];

for (const name of ['blog-theme', 'seed-theme']) {
  test(`${name}: no page prints hostile text as markup`, async () => {
    const { get } = siteWith(hostileTheme(name));
    const seen = [];
    for (const [path, query] of PAGES) {
      const { status, body } = await get(path, query);
      const html = String(body);
      assert.ok(status === 200 || status === 404, `${path}: ${status}`);
      assert.doesNotMatch(html, /Liquid error/i, path);
      const leak = LEAK.exec(html);
      assert.equal(leak, null, `${path}?${query ?? ''}: ${html.slice(Math.max(0, (leak?.index ?? 0) - 120), (leak?.index ?? 0) + 80)}`);
      // Escaped once: a reader must not see the entities themselves.
      assert.doesNotMatch(html, /&amp;(quot|lt|gt|#3[49]);/, `${path}: escaped twice`);
      seen.push(html);
    }
    const all = seen.join('');
    // The pages really held the text, so its absence as markup means something.
    for (const field of ['shop', 'blog', 'post_a1', 'author', 'page', 'product', 'collection', 'terms']) {
      assert.match(all, new RegExp(`${field}&(quot|#34);`), `${field} never reached a page`);
    }
  });

  test(`${name}: a closed store's page escapes too`, async () => {
    const site = siteWith(hostileTheme(name));
    site.store.closed = true;
    assert.doesNotMatch(String((await site.get('/')).body), LEAK);
  });

  test(`${name}: every output is escaped, or is markup on purpose`, () => {
    /** Sanitised where it is written, or built by the platform. */
    const MARKUP = [
      /^content_for_(header|layout)$/, /^(page|article|comment)\.content$/, /^(product|collection)\.description$/,
      /^block\.editor_attributes$/, /^section\.settings\.text( \| default: words)?$/, /^words$/,
      /\| image_tag: /,
      // Captured from outputs that are held to this list in `entry-themes.test.mjs`; `value` is cleaned rich text.
      /^(title|facts|value)$/,
      // The starter's `snippets/form-messages.liquid`, whose own outputs are held to this list.
      /^answer$/,
      // The drop escapes the merchant's plain text itself: see `private-store.test.mjs`.
      /^shop\.password_message$/,
    ];
    /** Numbers, dates, ids, choices from a list, and the theme's own words. */
    const FIXED = [
      /^routes\.\w+$/, /^(forloop\.index|level|id|success|serif|sans|section\.id|comment\.created_at|variant\.id|comment\.id|part\.title)$/,
      /^(cart\.item_count|item\.quantity|search\.results_count|shop\.(products|collections)_count|shop\.currency)$/,
      /^(product\.price|cart\.total_price|item\.(final_)?line_price)( \| money)?$/, /^template\.name$/,
      /^request\.locale \| default: 'en'$/, /^language\.iso_code$/, /^heading \| default: 'h3'$/, /^block\.settings\.level$/,
      /^settings\.(text_size|page_width|color_\w+|accent_colour) \| default: /, /^(date|'now'|comment\.created_at) \| date: '[^']*'$/,
      /^'[\w.]+' \| (t|asset_url)$/, /^'[\w.]+' \| t: (count|page|day|hour): ?[\w. ,:]+$/, /^paginate\.\w+$/,
    ];
    const ESCAPED = /\| (escape|escape \| newline_to_br|escape_once|handle|url_encode( \| replace: '\+', '%20')?)$/;
    for (const path of files(join(TOOLS, name)).filter((file) => file.endsWith('.liquid'))) {
      // Inside a capture the text is still being built; the capture is what gets printed.
      const text = readFileSync(join(TOOLS, name, path), 'utf8').replace(/\{%-? capture [\s\S]*?endcapture -?%\}/g, '');
      for (const [, output] of text.matchAll(/\{\{-?([\s\S]*?)-?\}\}/g)) {
        const value = output.trim();
        assert.ok(ESCAPED.test(value) || [...MARKUP, ...FIXED].some((rule) => rule.test(value)), `${path}: {{ ${value} }}`);
      }
    }
  });

  test(`${name}: theme:check has nothing to say about escaping`, () => {
    for (const path of files(join(TOOLS, name)).filter((file) => file.endsWith('.liquid'))) {
      const found = lintTemplate(path, readFileSync(join(TOOLS, name, path), 'utf8'));
      assert.deepEqual(found.filter((entry) => entry.rule === 'unescaped-text'), [], path);
    }
  });
}

test('a refused form gives back what was typed as text', async () => {
  const { post } = siteWith(hostileTheme('blog-theme'));
  const { status, body } = await post('/contact', {
    form_type: 'contact', email: evil('email'), body: evil('message'), return_to: '/pages/contact',
  });
  assert.equal(status, 422);
  assert.match(String(body), /message&(quot|#34);/);
  assert.doesNotMatch(String(body), LEAK);
});

test('menus and comments print names as text, escaped once', async () => {
  const engine = createThemeEngine(defaultContext(), { source: new FilesystemThemeSource(join(TOOLS, 'blog-theme')) });
  const link = { title: evil('link'), url: `/x${evil('address')}`, links: [] };
  const menu = await engine.renderFile('snippets/menu-links.liquid', { links: [{ ...link, links: [link] }], level: 1, id: 'm' });
  assert.match(menu, /link&(quot|#34);/);
  assert.doesNotMatch(menu, LEAK);

  // One name as a visitor wrote it, one the way the comments module hands it over.
  const comments = await engine.renderFile('sections/article-comments.liquid', {
    article: { comments_enabled: true, comments_count: 2, comments: [
      { id: '1', author: evil('reader'), content: '<p>Hi</p>' },
      { id: '2', author: 'O&#39;Brien', content: '<p>Hi</p>' },
    ] },
    blog: {}, section: { id: 's', settings: { page_size: 10 } },
  });
  assert.match(comments, /reader&(quot|#34);/);
  assert.match(comments, /O&#39;Brien/);
  assert.doesNotMatch(comments, LEAK);
});

test('an address that runs code never becomes a link', () => {
  const read = (url) => linkDrop({ title: 'x', url }, { load: {} }).url;
  assert.equal(read('java\nscript:alert(1)'), '');
  assert.equal(read('/pages/about'), '/pages/about');

  const document = { templatePath: 'templates/index.json', version: 1, sections: [{ id: 'a', type: 'bar', settings: {}, blocks: [], disabled: false }] };
  const schemas = { schemaFor: () => ({ name: 'Bar', settings: [{ type: 'url', id: 'link', label: 'Link' }, { type: 'color', id: 'ink', label: 'Ink' }] }) };
  const set = (settings) =>
    applyEdit(document, { expectedVersion: 1, action: { kind: 'update_settings', sectionId: 'a', settings } }, schemas, () => 'n');
  assert.throws(() => set({ link: 'javascript:alert(1)' }), { code: 'invalid' });
  assert.throws(() => set({ ink: 'red}</style><script>' }), { code: 'invalid' });
  assert.equal(set({ link: 'https://example.com', ink: '#fff' }).sections[0].settings.ink, '#fff');
});

test('theme:check points at text printed as markup, and not at a body', () => {
  const found = lintTemplate('a.liquid', '{{ article.title }}\n{{ article.title | escape }}\n{{ article.content }}\n{{ search.terms | upcase }}');
  assert.deepEqual(found.map((entry) => [entry.rule, entry.line]), [['unescaped-text', 1], ['unescaped-text', 4]]);
  assert.match(found[0].suggestion, /article\.title \| escape/);
});
