/**
 * Storefront · tests/first-party-themes.test.mjs
 * What a visitor meets on a site using one of our own two themes.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { resolveCompatMap, surfaceFrom } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';
import { POSTS, THEMES, blog, siteOn, themeSource } from './support/theme-site.mjs';

/** The text of the link with this class, and where it goes. */
const linkOf = (html, name) => {
  const found = new RegExp(`<a class="[^"]*${name}[^"]*"[^>]*href="([^"]*)"[^>]*>([\\s\\S]*?)</a>`).exec(html);
  return found && { href: found[1], text: found[2].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim() };
};

test('the older post is the older one, on the newest, a middle and the oldest post', async () => {
  const { get } = siteOn('blog-theme');
  const [newest, middle, oldest] = await Promise.all(
    [16, 15, 14].map(async (day) => (await get(`/blogs/news/december-${day}`)).html),
  );
  const older = (html) => linkOf(html, 'article-nav__older');
  const newer = (html) => linkOf(html, 'article-nav__newer');

  assert.deepEqual(older(middle), { href: '/blogs/news/december-14', text: 'Older post December 14' });
  assert.deepEqual(newer(middle), { href: '/blogs/news/december-16', text: 'Newer post December 16' });
  assert.equal(newer(newest), null);
  assert.equal(older(newest).text, 'Older post December 15');
  assert.equal(older(oldest), null);
  assert.equal(newer(oldest).text, 'Newer post December 15');
});

// -------------------------------------------- a home page nobody has set up

for (const name of ['blog-theme', 'seed-theme']) {
  test(`${name}: the home page shows the newest posts whatever the blogs are called`, async () => {
    const journal = { ...blog, handle: 'journal', title: 'Journal' };
    const one = (await siteOn(name, { blogs: [journal] }).get('/')).html;
    assert.match(one, /December 16/);
    // The header and the way to all posts lead to the only blog there is.
    assert.ok(one.split('href="/blogs/journal"').length > 2);

    const two = (await siteOn(name, { blogs: [journal, { ...blog, id: 'c', handle: 'recipes' }] }).get('/')).html;
    assert.match(two, /December 16/);
    // The posts come from both, so no link says that one blog has them all.
    assert.equal(two.split('href="/blogs/journal"').length, 2);

    const none = (await siteOn(name, { posts: [], blogs: [] }).get('/')).html;
    assert.doesNotMatch(none, /December|\/blogs\//);
  });
}

// ---------------------------------------------------- nobody else's names

const COMPAT = resolveCompatMap(
  JSON.parse(readFileSync(join(import.meta.dirname, '../config/theme-compat.json'), 'utf8')),
  'ours',
);
const foreign = { options: { themeGlobal: COMPAT.globalObject, sectionIdPrefix: COMPAT.sectionWrapper.idPrefix } };
const PATHS = [
  '/', '/blogs/news', '/blogs/news/december-15', '/pages/about', '/pages/contact', '/search', '/collections', '/cart', '/nothing',
];

for (const name of ['blog-theme', 'seed-theme']) {
  test(`${name}: no page names another platform`, async () => {
    const { get, store } = siteOn(name, foreign);
    const names = [COMPAT.globalObject.name, COMPAT.sectionWrapper.className, 'magento', 'wordpress', 'woocommerce'];
    const pages = await Promise.all(PATHS.map(async (path) => [path, (await get(path)).html]));
    store.closed = true;
    pages.push(['closed', (await get('/')).html]);
    for (const [path, html] of pages) {
      for (const wanted of names) assert.doesNotMatch(html, new RegExp(wanted, 'i'), `${path}: ${wanted}`);
    }
  });
}

test('a theme written elsewhere still finds the names it asks for, and only those', async () => {
  const theme = (script) =>
    new InMemoryThemeSource({
      'layout/theme.liquid': '<html><head>{{ content_for_header }}</head><body>{{ content_for_layout }}</body></html>',
      'templates/index.json': JSON.stringify({ sections: { a: { type: 'a' } }, order: ['a'] }),
      'sections/a.liquid': '<p>Hi</p>',
      'assets/theme.js': script,
    });
  const home = async (script) => (await siteOn(theme(script), foreign).get('/')).html;
  const { name } = COMPAT.globalObject;
  const { className } = COMPAT.sectionWrapper;

  const both = await home(`if (${name}.designMode) document.querySelector('.${className}')`);
  assert.match(both, new RegExp(`window\\.?\\[?.*${name}`));
  assert.match(both, new RegExp(`class="${className}"`));

  const styled = await home(`document.querySelector('.${className}')`);
  assert.match(styled, new RegExp(`class="${className}"`));
  assert.doesNotMatch(styled, new RegExp(`\\b${name}\\b`));

  assert.match(await home('1'), /<div id="section-a">/);
});

test('the starter theme is a blog: dates, pictures, tags, pages, and nothing about development', async () => {
  const many = Array.from({ length: 12 }, (_, index) => ({ ...POSTS[1], id: `m${index}`, handle: `m${index}`, title: `Post ${index}` }));
  const { get } = siteOn('seed-theme', { posts: many });
  const home = (await get('/')).html;
  assert.match(home, /<time datetime="2026-12-15[^>]*>December 15, 2026<\/time>/);
  assert.match(home, /<img[^>]*src="https:\/\/cdn\.test\/a\.jpg/);
  assert.match(home, /<a href="\/blogs\/news">Field notes<\/a>/);
  const blogPage = (await get('/blogs/news')).html;
  assert.match(blogPage, /href="\/blogs\/news\/tagged\/workshop"/);
  assert.match(blogPage, /rel="next" href="[^"]*page=2/);
  assert.match((await get('/fr/blogs/news')).html, />15 décembre 2026</);

  const { html: post } = await siteOn('seed-theme').get('/blogs/news/december-15');
  assert.equal(linkOf(post, 'article-older').text, 'Older post December 14');
  assert.equal(linkOf(post, 'article-newer').text, 'Newer post December 16');

  for (const path of PATHS) {
    for (const prefix of ['', '/fr']) {
      const { html } = await get(prefix + path);
      assert.doesNotMatch(html, /seeded|development store|\d products|translation missing|Liquid error/i, prefix + path);
    }
  }
});

test('the starter theme offers a shop only where there is one', async () => {
  const collections = { collectionCount: async () => 2, allCollections: async () => [] };
  assert.match((await siteOn('seed-theme', { data: collections }).get('/')).html, /Browse the collections/);
  const off = await surfaceFrom(async (id) => !['catalog', 'orders', 'checkout', 'customers'].includes(id));
  const site = siteOn('seed-theme', { data: collections, options: { surfaceFor: async () => off } });
  assert.doesNotMatch((await site.get('/')).html, /Collections|Cart/i);
});

test('a menu in the footer has the heading a merchant typed, or none', async () => {
  const link = { title: 'Search', url: '/search', links: [] };
  const linklists = async () => [{ handle: 'footer', title: 'Footer menu', links: [link] }];
  const { html } = await siteOn('blog-theme', { options: { linklists } }).get('/');
  assert.match(html, /<nav[^>]*aria-label="Footer"/);
  assert.match(html, />Search<\/a>/);
  assert.doesNotMatch(html, /Footer menu/);

  const group = JSON.parse(readFileSync(join(THEMES, 'blog-theme/sections/footer-group.json'), 'utf8'));
  group.sections.footer.blocks.menu.settings.heading = 'Read more';
  const own = Object.create(themeSource('blog-theme'), {});
  own.read = async (path) =>
    path === 'sections/footer-group.json' ? JSON.stringify(group) : themeSource('blog-theme').read(path);
  const titled = await siteOn(own, { options: { linklists } }).get('/');
  assert.match(titled.html, /<h2>Read more<\/h2>/);
});

test('a comment that is too long is told so, in both languages', async () => {
  const { post } = siteOn('blog-theme');
  const send = (path, body) =>
    post(path, { form_type: 'new_comment', 'comment[author]': 'Ana', 'comment[email]': 'ana@example.com', 'comment[body]': body });
  const long = await send('/blogs/news/december-15/comments', 'x'.repeat(5001));
  assert.equal(long.status, 422);
  assert.match(long.html, /Comment: Use 5000 characters or fewer\./);
  assert.doesNotMatch(long.html, /Write a message/);
  assert.match((await send('/blogs/news/december-15/comments', '')).html, /Comment: Write a comment before posting\./);
  assert.match((await send('/fr/blogs/news/december-15/comments', 'x'.repeat(5001))).html, /Commentaire\s: Utilisez 5000 caractères au maximum\./);
});

test('a refused message to the site keeps the name that was typed', async () => {
  const { post } = siteOn('blog-theme');
  const { status, html } = await post('/contact', {
    form_type: 'contact', name: 'Ana <b>', email: 'nope', body: 'Hello', return_to: '/pages/contact',
  });
  assert.equal(status, 422);
  assert.match(html, /name="name"[^>]*value="Ana &lt;b&gt;"/);
});

test('Folio says how big a picture is, leaves direction to the text, and asks for no missing icon', async () => {
  const { get } = siteOn('blog-theme');
  for (const path of ['/blogs/news', '/blogs/news/december-15']) {
    const { html } = await get(path);
    assert.match(html, /<img[^>]*width="1600"[^>]*height="1000"/, path);
    assert.match(html, /<h[12][^>]*dir="auto"/, path);
    assert.match(html, /<link rel="icon" href="data:,">/, path);
    // Without the script the menu must already be open.
    assert.match(html, /<details class="site-nav" data-site-nav open>/, path);
  }
});

test('the home page opens with the site’s name, once, with or without posts', async () => {
  for (const posts of [undefined, []]) {
    const { html } = await siteOn('blog-theme', { posts }).get('/');
    assert.equal(html.match(/<h1/g).length, 1);
    assert.match(html, /<h1 class="masthead__name[^>]*>\s*Marrow &amp; Co\s*<\/h1>/);
    assert.equal(/The first post is on its way/.test(html), posts !== undefined);
    assert.equal(/Latest posts/.test(html), posts === undefined);
  }
  const long = (await siteOn('blog-theme', { shop: { name: 'The Very Long Name of a Site' } }).get('/')).html;
  assert.match(long, /masthead__name--long/);
});

test('the choice of language is offered in the footer, and only when there is one', async () => {
  const offered = (html) => /<select id="footer-language-code"/.test(html);
  assert.ok(offered((await siteOn('blog-theme').get('/')).html));
  assert.ok(!offered((await siteOn('blog-theme', { shop: { enabledLocales: ['en'] } }).get('/')).html));
});

test('every tag has its own address, whatever script or signs it is written in', async () => {
  const tags = ['C', 'C++', 'C#', '日本語', 'أخبار', 'Q&A "x"'];
  const posts = POSTS.map((post) => ({ ...post, tags }));
  for (const theme of ['blog-theme', 'seed-theme']) {
    const { get } = siteOn(theme, { posts, data: { tagsOfBlog: () => tags } });
    for (const path of ['/blogs/news', '/blogs/news/december-15']) {
      const { html } = await get(path);
      const links = [...html.matchAll(/href="([^"]*\/tagged\/[^"]*)"/g)].map((match) => match[1]);
      assert.equal(links.length, tags.length, `${theme} ${path}`);
      assert.equal(new Set(links).size, tags.length, `${theme} ${path}: two tags share an address`);
      for (const tag of ['C++', 'C#', '日本語', 'أخبار', 'Q&A "x"']) {
        assert.ok(links.includes(`/blogs/news/tagged/${encodeURIComponent(tag)}`), `${theme} ${path} ${tag}: ${links}`);
      }
    }
  }
});

test('an excerpt cut at the end of a sentence ends in one mark', async () => {
  for (const [theme, words] of [['blog-theme', 34], ['seed-theme', 30]]) {
    for (const end of ['.', ',', '...']) {
      const text = `${'word '.repeat(words - 1)}right${end} And more after it.`;
      const posts = POSTS.map((post) => ({ ...post, excerpt: null, body: `<p>${text}</p>` }));
      const { html } = await siteOn(theme, { posts }).get('/blogs/news');
      assert.match(html, /word right\u2026</, `${theme} ${end}`);
    }
  }
});

test('a message that is too long is told so, and an empty one asks for words', async () => {
  for (const theme of ['blog-theme', 'seed-theme']) {
    const { post } = siteOn(theme);
    const send = async (body, prefix = '') =>
      (await post(`${prefix}/contact`, { form_type: 'contact', email: 'a@b.test', body, return_to: `${prefix}/pages/contact` })).html;
    const long = await send('x'.repeat(10_001));
    assert.match(long, /That is longer than this form accepts\./, theme);
    assert.doesNotMatch(long, /Add a message so/, theme);
    assert.match(await send('x'.repeat(10_001), '/fr'), /Ce texte est plus long que ce que le formulaire accepte\./, theme);
    const empty = await send('  ');
    assert.match(empty, /Add a message so/, theme);
    assert.doesNotMatch(empty, /longer than/, theme);
  }
});

test('the starter contact page has its form without being given a template', async () => {
  const page = (handle, templateSuffix = null) => ({ id: handle, handle, title: 'T', body: '<p>W</p>', templateSuffix });
  const forms = async (own) =>
    ((await siteOn('seed-theme', { data: { pageByHandle: async () => own } }).get(`/pages/${own.handle}`)).html
      .match(/<form[^>]*contact-form/g) ?? []).length;
  assert.equal(await forms(page('contact')), 1);
  assert.equal(await forms(page('write-to-us', 'contact')), 1);
  assert.equal(await forms(page('contact', 'contact')), 1);
  assert.equal(await forms(page('about')), 0);
});

test('Folio asks for no address until a merchant adds the form', async () => {
  const { html } = await siteOn('blog-theme').get('/');
  assert.doesNotMatch(html, /newsletter/);
  const { presets } = JSON.parse(
    /{% schema %}([\s\S]*?){% endschema %}/.exec(await themeSource('blog-theme').read('sections/newsletter.liquid'))[1],
  );
  assert.equal(presets.length, 1, 'and it is there to add');
});

test('with commerce off, neither theme names a cart, a product or a collection on any page', async () => {
  const off = await surfaceFrom(async (id) => !['catalog', 'orders', 'checkout', 'customers'].includes(id));
  const paths = ['/', '/blogs/news', '/blogs/news/december-15', '/pages/about', '/pages/contact', '/search', '/nowhere'];
  for (const theme of ['blog-theme', 'seed-theme']) {
    const site = siteOn(theme, { options: { surfaceFor: async () => off } });
    for (const prefix of ['', '/fr']) {
      for (const path of paths) {
        const { html } = await site.get(`${prefix}${path === '/' && prefix ? '' : path}`, path === '/search' ? 'q=december' : '');
        assert.doesNotMatch(html, /\bcart\b|panier|\/products|\/collections|checkout/i, `${theme} ${prefix}${path}`);
      }
    }
  }
});

test('Folio closes its menu on a phone before anything is painted', async () => {
  const { html } = await siteOn('blog-theme').get('/');
  const [, script] = /<\/details>\s*<script[^>]*>([\s\S]*?)<\/script>\s*<ul class="site-header__tools"/.exec(html) ?? [];
  assert.ok(script, 'nothing closes the menu until the theme’s own file has arrived');
  for (const wide of [false, true]) {
    const nav = { open: true, setAttribute(name) { this[name] = true; } };
    new Function('document', 'matchMedia', script)({ currentScript: { previousElementSibling: nav } }, () => ({ matches: wide }));
    assert.deepEqual([nav.open, nav['data-ready']], [wide, true]);
  }
  // Hidden only once closed: with no scripts the menu is there to use.
  assert.doesNotMatch(readFileSync(join(THEMES, 'blog-theme/assets/theme.css'), 'utf8'), /scripting: enabled/);
});

test('the starter offers its languages and policies in the footer, where there are any', async () => {
  const policies = async () => ({ privacy: { title: 'Privacy', body: '<p>None kept.</p>', url: '/policies/privacy-policy', handle: 'privacy-policy' } });
  const { get, store } = siteOn('seed-theme', { data: { policies } });
  const { html } = await get('/fr/blogs/news');
  const footer = html.slice(html.indexOf('<footer'));
  assert.match(footer, /<label for="language">Langue<\/label>[\s\S]*<option value="fr" lang="fr" selected>français<\/option>[\s\S]*Changer de langue<\/button>/);
  assert.match(footer, /href="[^"]*\/policies\/privacy-policy"/);
  store.closed = true;
  assert.doesNotMatch((await get('/')).html, /id="language"|policies\//, 'a closed site offers neither');
  const plain = (await siteOn('seed-theme', { shop: { enabledLocales: ['en'] } }).get('/')).html;
  assert.doesNotMatch(plain, /id="language"|policies\//);
});

test('the starter leads to the answer of a form, and to the field that is wrong', async () => {
  const { get, post } = siteOn('seed-theme');
  const first = (await get('/pages/contact')).html;
  assert.match(first, /Name <span class="optional">\(optional\)<\/span>/);
  assert.doesNotMatch(first, /aria-invalid|contact-answer/);
  const { html } = await post('/contact', { form_type: 'contact', email: 'nope', body: 'Hello', return_to: '/pages/contact' });
  assert.match(html, /id="contact-answer" role="alert" tabindex="-1"/);
  assert.match(html, /getElementById\('contact-answer'\)\.focus/);
  assert.match(html, /<input[^>]*type="email"[^>]*aria-invalid="true" aria-describedby="contact-answer"/);
  assert.equal(html.match(/aria-invalid/g).length, 1, 'only the wrong one');
  const comment = (await post('/fr/blogs/news/december-15/comments', {
    form_type: 'new_comment', 'comment[author]': 'Ana', 'comment[email]': 'ana@example.com', 'comment[body]': '',
  })).html;
  assert.match(comment, /id="comment-answer" role="alert"/);
  assert.match(comment, /<textarea[^>]*aria-invalid="true" aria-describedby="comment-answer"/);
});

test('the starter answers a comment in its own words when a site keeps an older copy of the messages', async () => {
  const older = readFileSync(join(THEMES, 'tests/fixtures/starter-shipped/snippets/form-messages.liquid'), 'utf8');
  const own = Object.create(themeSource('seed-theme'), {});
  // Not the engine kept for the theme as it is shipped.
  own.reuseKey = undefined;
  own.read = async (path) =>
    path === 'snippets/form-messages.liquid' ? `${older}<p>Mine</p>` : themeSource('seed-theme').read(path);
  const { get, post } = siteOn(own);
  const said = (html, id) => new RegExp(`<div[^>]*id="${id}"[^>]*>([\\s\\S]*?)</div>`).exec(html)?.[1].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
  const send = (body) => post('/blogs/news/december-15/comments', {
    form_type: 'new_comment', 'comment[author]': 'Ana', 'comment[email]': 'ana@example.com', 'comment[body]': body,
  });
  const words = JSON.parse(readFileSync(join(THEMES, 'seed-theme/locales/en.default.json'), 'utf8'));
  const posted = (await get('/blogs/news/december-15', 'posted=commented')).html;
  assert.equal(said(posted, 'comment-answer'), words.blogs.comments.success);
  assert.ok(!posted.includes(words.contact.success));
  const refused = (await send('')).html;
  assert.match(refused, /aria-describedby="comment-answer"/);
  assert.match(said(refused, 'comment-answer'), /Write a comment/);
  assert.equal(refused.match(/id="comment-answer"/g).length, 1);

  const contact = (await post('/contact', { form_type: 'contact', email: 'nope', body: 'Hello', return_to: '/pages/contact' })).html;
  assert.match(contact, /aria-describedby="contact-answer"/);
  assert.equal(said(contact, 'contact-answer'), `${words.contact.errors.email} Mine`, 'their own copy is shown, with the words it asks for');
});

test('Folio says which field of a form is wrong, and only that one', async () => {
  const { get, post } = siteOn('blog-theme');
  const marked = (html) => [...html.matchAll(/<(?:input|textarea)[^>]*\bname="([^"]+)"[^>]*aria-invalid="true" aria-describedby="([^"]+)"/g)].map(([, name, by]) => [name, new RegExp(`id="${by}" role="alert"`).test(html)]);
  assert.doesNotMatch((await get('/pages/contact')).html, /aria-invalid/);
  const contact = (form) => post('/contact', { form_type: 'contact', return_to: '/pages/contact', ...form });
  assert.deepEqual(marked((await contact({ email: 'nope', body: 'Hello' })).html), [['email', true]]);
  assert.deepEqual(marked((await contact({ email: 'a@b.test', body: ' ' })).html), [['body', true]]);
  assert.doesNotMatch((await contact({ email: 'a@b.test', body: 'x', form_type: 'other' })).html, /aria-invalid/);
  const own = Object.create(themeSource('blog-theme'), {});
  own.read = async (path) =>
    path === 'templates/index.json'
      ? JSON.stringify({ sections: { list: { type: 'newsletter', settings: {} } }, order: ['list'] })
      : themeSource('blog-theme').read(path);
  const letter = await siteOn(own).post('/contact', { form_type: 'customer', email: 'nope', body: 'Please', return_to: '/' });
  assert.deepEqual(marked(letter.html), [['email', true]]);
  const comment = await post('/fr/blogs/news/december-15/comments', {
    form_type: 'new_comment', 'comment[author]': '', 'comment[email]': 'nope', 'comment[body]': 'Bien',
  });
  assert.deepEqual(marked(comment.html), [['comment[author]', true], ['comment[email]', true]]);
});
