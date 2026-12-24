/**
 * apps/api · tests/page-origin.e2e.test.mjs
 * What a visitor sends as Host or scheme is in no page that others read.
 *
 * A kept page is one for every port and scheme of the store. Its stylesheet used
 * to be named by whoever asked first, so one odd request took the styling from
 * everybody after it for a minute.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, test } from 'node:test';

import { askerOf, merchantOf } from './hostile-theme.mjs';
import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { dropWorktreeDatabase } from './stack.mjs';

const SUFFIX = '_origin';
const SHOP = 'acme-us.localhost';
const ODD = /4444|evil\.example/;
const skip = !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`;

let api;
let owner;

before(async () => {
  if (skip) return;
  api = await startOwnApi(SUFFIX, { TRUSTED_PROXIES: '10.0.0.1' });
  owner = await merchantOf(askerOf(api), { storeId: 'seed-store-us' });
  const ok = async (method, path, body) => {
    const answer = await owner.admin(method, path, body);
    assert.ok(answer.status < 300, `${method} ${path}: ${answer.text.slice(0, 400)}`);
    return answer.data;
  };
  await owner.wear({
    'layout/theme.liquid': (source) => source.replace('</head>', `
      <meta property="og:image" content="{{ 'theme.css' | asset_url }}">
      <script type="application/ld+json">{"@type":"Thing","image":"{{ 'theme.css' | asset_url }}"}</script>
      <meta name="host" content="{{ request.host }}"></head>`),
  });
  await ok('PATCH', '/auth/store-profile', { locales: ['en-US', 'fr-FR'] });
  const blog = await ok('POST', '/content/blogs', { title: 'Origin', handle: 'origin' });
  await ok('POST', '/content/blog_posts', { title: 'Post', handle: 'post', blogId: blog.id, body: '<p>Text</p>', status: 'published' });
  await ok('POST', '/storefront/url-redirects', { from: '/moved', to: '/blogs/origin' });
});
after(async () => {
  await api?.stop();
  if (!skip) await dropWorktreeDatabase(SUFFIX);
});

const get = (path, headers = {}) =>
  new Promise((done, failed) => {
    http.get({ host: '127.0.0.1', port: api.port, path, headers: { host: `${SHOP}:${api.port}`, ...headers } }, (answer) => {
      const parts = [];
      answer.on('data', (part) => parts.push(part));
      answer.on('end', () => done({ status: answer.statusCode, headers: answer.headers, body: Buffer.concat(parts).toString() }));
    }).on('error', failed);
  });
/** Everything a caller can say about where they are, none of it from a proxy we trust. */
const odd = { host: `${SHOP}:4444`, 'x-forwarded-host': 'evil.example', 'x-forwarded-proto': 'https', forwarded: 'host=evil.example;proto=https' };

test('the first caller’s port and scheme are nowhere in the page the next one is given', { skip }, async () => {
  for (const path of ['/', '/blogs/origin', '/fr-fr/blogs/origin/post', '/blogs/origin?page=9']) {
    const first = await get(path, odd);
    const next = await get(path);
    assert.equal(next.headers['x-cache'], 'hit', path);
    for (const { status, headers, body } of [first, next]) {
      assert.equal(status, 200);
      assert.doesNotMatch(JSON.stringify(headers) + body, ODD, path);
      const sheet = /<link[^>]*rel="stylesheet"[^>]*href="([^"]*)"/.exec(body)[1];
      assert.match(sheet, /^\/assets\/theme\.css/);
      assert.equal((await get(sheet.replaceAll('&amp;', '&'))).status, 200);
      // Read outside the page, so named in full, and by the store's own address.
      const own = new URL(/<link rel="canonical" href="([^"]*)"/.exec(body)[1]).origin;
      assert.ok(body.includes(`property="og:image" content="${own}/assets/theme.css`));
      assert.ok(body.includes(`"image":"${own}/assets/theme.css`));
      assert.equal(/name="host" content="([^"]*)"/.exec(body)[1], new URL(own).host);
    }
  }
});

test('nor in a feed, the sitemap, robots.txt, a redirect or a page that is not there', { skip }, async () => {
  for (const path of ['/blogs/origin.atom', '/sitemap.xml', '/sitemap_article_1.xml', '/robots.txt', '/moved', '/fr-fr/moved', '/favicon.ico', '/nowhere', '/search?q=post']) {
    const { headers, body } = await get(path, odd);
    assert.doesNotMatch(JSON.stringify(headers) + body, ODD, path);
  }
});

test('a theme from elsewhere: `https:` before its files, window_size and layout none', { skip }, async () => {
  const file = "https:{{ 'theme.css' | asset_url }}";
  await owner.wear({
    'layout/theme.liquid': (source) => source.replace('</head>', `
      <meta property="og:image" content="${file}">
      <script type="application/ld+json">{"@type":"Thing","image":"${file}"}</script>
      <link rel="preload" as="style" href="${file}"><style>.x{background:url(${file})}</style></head>`),
    'templates/blog.plain.liquid': `{% layout none %}{"posts":[{% paginate blog.articles by 1, window_size: 1 %}{% for article in blog.articles %}"{{ article.title }}"{% endfor %}],"parts":"{% for part in paginate.parts %}{{ part.title }} {% endfor %}"{% endpaginate %}}`,
  });
  for (const path of ['/', '/blogs/origin/post']) {
    for (const { body } of [await get(path, odd), await get(path)]) {
      assert.doesNotMatch(body, ODD, path);
      assert.doesNotMatch(body, /https?:\/(?:assets|files|platform)/, path);
      const own = new URL(/<link rel="canonical" href="([^"]*)"/.exec(body)[1]).origin;
      assert.ok(body.includes(`property="og:image" content="${own}/assets/theme.css`));
      assert.ok(body.includes(`"image":"${own}/assets/theme.css`));
      const [, link] = /rel="preload" as="style" href="([^"]*)"/.exec(body);
      const [, style] = /background:url\(([^)]*)\)/.exec(body);
      for (const address of [link, style]) {
        assert.match(address, /^\/assets\/theme\.css/);
        assert.equal((await get(address)).status, 200);
      }
    }
  }
  const { data: blog } = await owner.admin('POST', '/content/blogs', { title: 'Plain', handle: 'plain', templateSuffix: 'plain' });
  for (const title of ['A', 'B', 'C', 'D', 'E']) {
    const made = await owner.admin('POST', '/content/blog_posts', { title, blogId: blog.id, body: '<p>T</p>', status: 'published' });
    assert.ok(made.status < 300, made.text);
  }
  const first = await get('/blogs/plain');
  assert.equal(first.status, 200);
  assert.equal(JSON.parse(first.body).posts.length, 1, first.body);
  assert.equal(JSON.parse(first.body).parts, '1 … 5 ');
  assert.equal(JSON.parse((await get('/blogs/plain?page=3')).body).parts, '1 … 3 … 5 ');
});

test('a kept page answers what its own reader asked, and not what the first one did', { skip }, async () => {
  await owner.wear({
    'templates/blog.asks.liquid': '{% layout none %}<p>{{ request.params.word }}</p>',
    'templates/blog.lists.liquid': '{% layout none %}<p>{% for param in request.params %}{{ param[1] }}{% endfor %}</p>',
    'sections/asks.liquid': '<p>{{ predictive_search.terms }}|{{ request.params.word }}</p>',
  });
  for (const [handle, templateSuffix] of [['asks', 'asks'], ['asks-too', 'asks'], ['lists', 'lists']]) {
    const made = await owner.admin('POST', '/content/blogs', { title: handle, handle, templateSuffix });
    assert.ok(made.status < 300, made.text);
  }
  const read = async (path) => {
    const { status, headers, body } = await get(path);
    assert.equal(status, 200, path);
    return `${(headers['x-cache'] ?? '').split(':')[0]} ${/<p>(.*)<\/p>/.exec(body)[1]}`;
  };
  const inTurn = async (path, queries) => {
    const said = [];
    for (const query of queries) said.push(await read(`${path}${query}`));
    return said;
  };
  assert.deepEqual(await inTurn('/blogs/asks', ['', '?word=one', '?word=two', '?word=one', '', '?utm_source=a', '?utm_source=b&word=two']),
    ['miss ', 'miss one', 'miss two', 'hit one', 'hit ', 'hit ', 'hit two']);
  assert.deepEqual(await inTurn('/blogs/asks-too', ['?word=one', '', '?word=two']), ['miss one', 'miss ', 'miss two']);
  assert.deepEqual(await inTurn('/blogs/lists', ['', '?a=one', '?b=two', '?b=two']), ['bypass ', 'bypass one', 'bypass two', 'bypass two']);
  // One section alone: its answer is each reader's own.
  const words = await inTurn('/search/suggest?section_id=asks&q=', ['', 'one', 'two&word=x', 'two', 'one']);
  assert.deepEqual(words.map((said) => said.split(' ').at(-1).split('|')[0]), ['', 'one', 'two', 'two', 'one']);
  assert.ok(words.every((said) => !said.startsWith('hit')), String(words));
});

test('a page with its reader’s whole address in it is given to nobody else', { skip }, async (t) => {
  const own = {
    'request.url': '{{ request.url }}',
    'request.query_string': '{{ request.query_string }}',
    'through a filter': "{{ request | json }}",
    'through a snippet': "{% render 'says-where' %}",
    'through a snippet, handed over': "{% render 'says-what', it: request %}",
    'through a section': "{% section 'says-where' %}",
    'all parameters': '{% for param in request.params %}{{ param[1] }}{% endfor %}',
  };
  const names = Object.keys(own);
  await owner.wear({
    ...Object.fromEntries(names.map((name, at) => [`templates/blog.own${at}.liquid`, `{% layout none %}${own[name]}`])),
    'snippets/says-where.liquid': '{{ request.url }}',
    'snippets/says-what.liquid': '{{ it.query_string }}',
    'sections/says-where.liquid': '{{ request.url }}',
  });
  for (const [at, name] of names.entries()) {
    const made = await owner.admin('POST', '/content/blogs', { title: name, handle: `own-${at}`, templateSuffix: `own${at}` });
    assert.ok(made.status < 300, made.text);
    await t.test(name, async () => {
      for (const [query, word] of [['?mine=FIRST', 'FIRST'], ['', null], ['?x=SECOND', 'SECOND'], ['?mine=FIRST', 'FIRST'], ['', null]]) {
        const { status, headers, body } = await get(`/blogs/own-${at}${query}`);
        assert.equal(status, 200);
        assert.deepEqual(body.match(/FIRST|SECOND/g)?.at(0) ?? null, word, body);
        assert.match(headers['x-cache'], /^bypass/);
      }
    });
  }
});

test('the links of the filters carry the address of their own reader', { skip }, async () => {
  await owner.wear({
    'layout/theme.liquid': (source) => source.replace('</body>', `{% for filter in collection.filters %}{% for value in filter.values %}<i data-link="{{ value.url_to_add }}"></i>{% endfor %}{% endfor %}</body>`),
  }, 'seed-theme');
  const links = async (query) => {
    const { status, headers, body } = await get(`/collections/all${query}`);
    assert.equal(status, 200);
    const found = body.match(/data-link="[^"]*"/g) ?? [];
    assert.ok(found.length > 0, 'the collection has filters');
    return { kept: headers['x-cache'].split(':')[0], words: [...new Set(found.join().match(/FIRST|SECOND/g) ?? [])] };
  };
  assert.deepEqual(await links('?mine=FIRST'), { kept: 'bypass', words: ['FIRST'] });
  assert.deepEqual(await links('?mine=SECOND'), { kept: 'bypass', words: ['SECOND'] });
  assert.deepEqual(await links('?sort_by=title-ascending'), { kept: 'miss', words: [] });
  assert.deepEqual(await links('?sort_by=title-ascending'), { kept: 'hit', words: [] });
  assert.deepEqual(await links(''), { kept: 'miss', words: [] });
  assert.deepEqual(await links('?mine=FIRST'), { kept: 'hit', words: [] });
});

test('what one reader narrowed or ordered is in nobody else’s page, whatever the page', { skip }, async (t) => {
  // Any page can draw a collection, and with it the links of its filters and the order.
  const drawn = `{% for filter in shown.filters %}{% for value in filter.values %}<i data-link="{{ value.url_to_add }}"></i>{% endfor %}{% endfor %}<b>{{ shown.sort_by }}</b>`;
  await owner.wear({
    'templates/list-collections.liquid': `{% layout none %}{% for shown in collections limit: 1 %}${drawn}{% endfor %}`,
    'templates/product.liquid': `{% layout none %}{% for shown in product.collections limit: 1 %}${drawn}{% endfor %}`,
    'templates/search.liquid': '{% layout none %}<b>{% for option in search.sort_options %}{% if option.active %}{{ option.value }}{% endif %}{% endfor %}</b>',
  }, 'seed-theme');
  const read = async (path, query) => {
    const { status, headers, body } = await get(`${path}${query}`);
    assert.equal(status, 200, path);
    return {
      kept: headers['x-cache'].split(':')[0], noindex: headers['x-robots-tag'] !== undefined,
      links: body.includes('data-link='), planted: body.includes('PLANTED'), order: /<b>(.*)<\/b>/.exec(body)[1],
    };
  };
  for (const [path, links] of [['/collections?', true], ['/products/liquid-snowboard?', true], ['/search?q=liquid&', false]]) {
    await t.test(path, async () => {
      const first = await read(path, 'filter.p.vendor=PLANTED&sort_by=title-ascending');
      assert.deepEqual(first, { kept: 'miss', noindex: links, links, planted: links, order: 'title-ascending' });
      const next = await read(path, '');
      assert.deepEqual([next.kept, next.links, next.planted, next.noindex], ['miss', links, false, false]);
      assert.notEqual(next.order, 'title-ascending');
      assert.deepEqual(await read(path, 'utm_source=a'), { ...next, kept: 'hit' });
      assert.deepEqual(await read(path, ''), { ...next, kept: 'hit' });
      assert.equal((await read(path, 'sort_by=title-descending')).order, 'title-descending');
    });
  }
});

test('the header a filter brings is not kept for the bare address', { skip }, async () => {
  for (const theme of ['blog-theme', 'seed-theme']) {
    await owner.wear({}, theme);
    await get('/?filter.p.vendor=PLANTED');
    const next = await get('/');
    assert.deepEqual([next.headers['x-robots-tag'], next.headers['x-cache']], [undefined, 'hit'], theme);
    // A list that is narrowed says so, as before.
    assert.match((await get('/collections/all?filter.p.vendor=PLANTED')).headers['x-robots-tag'], /noindex/);
    // Our own themes ask for neither: whatever else is sent, it is one kept page.
    for (const path of ['/', '/blogs/origin', '/blogs/origin/post']) {
      await get(path);
      assert.equal((await get(`${path}?utm_source=a&sort_by=title-ascending&filter.p.tag=b`)).headers['x-cache'], 'hit', `${theme} ${path}`);
    }
  }
});

test('a theme full of tags that never end still has its pages', { skip }, async () => {
  await owner.wear({ 'layout/theme.liquid': (source) => `${source}${'<script application/ld+json '.repeat(1_800)}` });
  const { status, body } = await get('/blogs/origin/post');
  assert.equal(status, 200);
  assert.match(body, /<p>Text<\/p>/);
});
