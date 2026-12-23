/**
 * Storefront · tests/comments.test.mjs
 * Posting a comment through the real handler: what is refused, what is echoed,
 * and what the page cache may keep.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><head></head><body>{{ content_for_layout }}</body></html>',
  'templates/article.liquid':
    '{% paginate article.comments by 2 %}[{% for c in article.comments %}<i id="{{ c.url }}">{{ c.author }}:{{ c.content }}</i>{% endfor %}]pages={{ paginate.pages }}{% endpaginate %}' +
    'count={{ article.comments_count }} on={{ article.comments_enabled? }} mod={{ article.moderated? }}' +
    "{% form 'new_comment', article %}{% if form.posted_successfully? %}THANKS{% endif %}" +
    '{% for f in form.errors %}<b>{{ f }}={{ form.errors.messages[f] }}</b>{% endfor %}' +
    '<input value="{{ form.author }}"><textarea>{{ form.body }}</textarea>{% endform %}' +
    "{% form 'contact' %}{% if form.posted_successfully? %}CONTACT-SENT{% endif %}{% if form.errors %}CONTACT-ERR{% endif %}{% endform %}",
});

const BLOG = { id: 'b1', handle: 'news', title: 'News', commentPolicy: 'moderated' };
const POST = { id: 'a1', blogId: 'b1', handle: 'linen', title: 'Linen', body: '<p>x</p>' };

function shop({ policy = 'moderated', published = [], limit, locales = ['en'] } = {}) {
  const submitted = [];
  const handler = new StorefrontHandler(
    {
      resolve: async () => ({
        storeId: 's1', theme, themeVersion: 'v1',
        data: {
          shop: async () => ({
            id: 's1', handle: 'demo', name: 'Demo', domain: 'demo.example', currency: 'USD',
            defaultLocale: locales[0], enabledLocales: locales,
          }),
          settings: async () => ({}), redirects: async () => [],
          blogByHandle: async (handle) => (handle === 'news' ? BLOG : null),
          articleByHandle: async (blog, handle) => (blog === 'news' && handle === 'linen' ? POST : null),
          blogOfArticle: async () => BLOG,
        },
        comments: {
          policyOf: async () => policy,
          published: async () => published,
          publishedCounts: async () => new Map([['a1', published.length]]),
          submit: async (input) =>
            policy === 'disabled' ? null : (submitted.push(input), { status: 'pending' }),
        },
      }),
    },
    { pageCache: new MemoryPageCache(), commentLimit: limit },
  );
  const get = (query = '') =>
    handler.handle({ host: 'demo.example', path: '/blogs/news/linen', query, method: 'GET' });
  const post = (form = {}, over = {}) =>
    handler.handle({
      host: 'demo.example', path: '/blogs/news/linen/comments', query: '', method: 'POST',
      clientIp: '203.0.113.7', userAgent: 'UA', origin: 'https://demo.example',
      form: { 'comment[author]': 'Ann', 'comment[email]': 'a@b.co', 'comment[body]': 'Hi', ...form },
      ...over,
    });
  return { get, post, submitted };
}

const comment = (id, over = {}) => ({
  id, author: 'Ann', content: 'Hi', createdAt: new Date(0), updatedAt: new Date(0), ...over,
});

test('the form posts to its article, and a good comment comes back to it', async () => {
  const { get, post, submitted } = shop();
  assert.match(String((await get()).body), /action="\/blogs\/news\/linen\/comments#comment_form"/);
  const response = await post();
  assert.equal(response.status, 303);
  assert.equal(response.headers.location, '/blogs/news/linen?posted=commented');
  assert.equal(submitted.length, 1);
  assert.equal(submitted[0].authorName, 'Ann');
  assert.equal(submitted[0].postId, 'a1');
});

test('a stranger’s name and words are inert on the page', async () => {
  const { get } = shop({
    published: [comment('c1', { author: '"><script>a</script>', content: '<img onerror=x>\n\nb\nc' })],
  });
  const body = String((await get()).body);
  assert.doesNotMatch(body, /<script>a|<img/);
  assert.match(body, /<p>&lt;img onerror=x&gt;<\/p><p>b<br>c<\/p>/);
  assert.match(body, /id="\/blogs\/news\/linen#c1"/);
});

test('an address given as a name is neither taken nor shown', async () => {
  const { post, submitted } = shop();
  assert.equal((await post({ 'comment[author]': 'ann@example.test' })).status, 422);
  assert.equal(submitted.length, 0);
  // One stored before that was refused.
  const { get } = shop({ published: [comment('c1', { author: 'ann@example.test' })] });
  assert.doesNotMatch(String((await get()).body), /ann@|example\.test/);
});

test('comments paginate, count, and report their policy', async () => {
  const { get } = shop({ published: [comment('1'), comment('2'), comment('3')] });
  const first = String((await get()).body);
  assert.match(first, /pages=2count=3 on=true mod=true/);
  assert.equal(first.match(/<i /g).length, 2);
  assert.equal(String((await get('page=2')).body).match(/<i /g).length, 1);
  assert.match(String((await shop({ policy: 'disabled' }).get()).body), /on=false mod=false/);
});

test('a refused comment names each field, echoes safely and stores nothing', async () => {
  const { post, submitted } = shop();
  const response = await post({
    'comment[author]': '"><script>x</script>', 'comment[email]': 'nope', 'comment[body]': 'y'.repeat(5001),
  });
  assert.equal(response.status, 422);
  assert.equal(response.cacheKey, null);
  assert.equal(response.headers['cache-control'], 'no-store');
  const body = String(response.body);
  assert.match(body, /<b>email=Enter a valid email address\.<\/b><b>body=Use 5000 characters or fewer\.<\/b>/);
  assert.doesNotMatch(body, /"><script>x/);
  assert.doesNotMatch(body, /CONTACT-ERR/);
  assert.equal(submitted.length, 0);
});

test('the refusal is in the reader’s language, and the way back keeps it', async () => {
  const { post } = shop({ locales: ['en', 'fr'] });
  const path = '/fr/blogs/news/linen/comments';
  assert.match(String((await post({ 'comment[email]': '' }, { path })).body), /Entrez votre adresse courriel/);
  assert.equal((await post({}, { path })).headers.location, '/fr/blogs/news/linen?posted=commented');
});

test('a thank-you page is neither stored for others nor hidden by a stored page', async () => {
  const { get } = shop();
  assert.match(String((await get('posted=commented')).body), /THANKS/);
  const plain = await get();
  assert.doesNotMatch(String(plain.body), /THANKS/);
  assert.equal((await get()).headers['x-cache'], 'hit');
  const mine = await get('posted=commented');
  assert.match(String(mine.body), /THANKS/);
  assert.doesNotMatch(String(mine.body), /CONTACT-SENT/);
  assert.equal(mine.headers['cache-control'], 'no-store');
});

test('another site, a flood, a missing post and a closed blog store nothing', async () => {
  const { post, submitted } = shop();
  assert.equal((await post({}, { origin: 'https://evil.test' })).status, 422);
  assert.equal((await post({}, { path: '/blogs/news/draft/comments' })).status, 404);
  assert.equal(submitted.length, 0);

  const flood = shop({ limit: async () => ({ allowed: false, retryAfterSeconds: 30 }) });
  const refused = await flood.post();
  assert.equal(refused.status, 429);
  assert.equal(refused.headers['retry-after'], '30');
  assert.equal(refused.headers['cache-control'], 'no-store');
  assert.match(refused.headers['content-type'], /^text\/html/, 'the post itself, not a bare line');
  assert.equal(flood.submitted.length, 0);

  assert.equal((await shop({ policy: 'disabled' }).post()).status, 422);
});

test('a filled hidden field is passed on for the spam check, and answered as a success', async () => {
  const { post, submitted } = shop();
  assert.equal((await post({ 'contact[fax]': '1' })).headers.location, '/blogs/news/linen?posted=commented');
  assert.equal(submitted[0].trapped, true);
  // With nothing usable in it there is nothing to keep, and still nothing to learn.
  assert.equal((await post({ 'contact[fax]': '1', 'comment[email]': '' })).status, 303);
  assert.equal(submitted.length, 1);
  assert.equal((await shop({ policy: 'disabled' }).post({ 'contact[fax]': '1' })).status, 303);
});

test('the form says when it was shown, except when it is handed back to correct', async () => {
  const { get, post, submitted } = shop();
  const shown = /name="form_rendered_at" value="(\d{13})"/.exec(String((await get()).body))[1];
  await post({ form_rendered_at: String(Number(shown) - 60_000) });
  assert.ok(submitted[0].elapsedMs >= 60_000);
  await post({ form_rendered_at: 'soon' });
  assert.equal(submitted[1].elapsedMs, null);
  assert.doesNotMatch(String((await post({ 'comment[email]': 'nope' })).body), /form_rendered_at/);
});

test('correcting a comment does not use up the budget', async () => {
  let asked = 0;
  const { post, submitted } = shop({
    limit: async () => ({ allowed: ++asked <= 1, retryAfterSeconds: 30 }),
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    assert.equal((await post({ 'comment[email]': 'nope' })).status, 422);
  }
  assert.equal((await post()).status, 303);
  assert.equal((await post()).status, 429);
  assert.equal(submitted.length, 1);
});

test('a refused flood is told so in the language it was reading', async () => {
  const { post } = shop({
    locales: ['en', 'fr'],
    limit: async () => ({ allowed: false, retryAfterSeconds: 30 }),
  });
  const refused = await post({}, { path: '/fr/blogs/news/linen/comments' });
  assert.match(String(refused.body), /Trop de tentatives/);
  const contact = await post({ form_type: 'contact', email: 'a@b.co', body: 'x' }, { path: '/fr/contact' });
  assert.notEqual(contact.status, 429, 'commenting never uses up the contact budget');
});
