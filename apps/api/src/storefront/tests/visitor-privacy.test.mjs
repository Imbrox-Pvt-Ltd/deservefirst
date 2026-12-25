/**
 * Storefront · tests/visitor-privacy.test.mjs
 * What a page asks its visitors, what waits for the answer, and that neither
 * the page cache nor the content policy is in the way.
 *
 * The browser's half runs here too, in a small stand-in for a page: which
 * region is asked, what an answer lets through, and what an opt-out stops.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';

import { StorefrontHandler } from '../../../dist/storefront/api/index.js';
import { PixelService, PrivacyService, VISITOR_SCRIPT } from '../../../dist/storefront/application/index.js';
import { NO_PRIVACY, pixelDocument, REGION_ZONES, regionsOf, withFramesHeld } from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource, MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const FILM = 'https://www.youtube.com/embed/abc';
const theme = new InMemoryThemeSource({
  'layout/theme.liquid': '<html><head><title>x</title></head><body>{{ content_for_layout }}</body></html>',
  'templates/index.liquid': `Home <iframe src="${FILM}"></iframe><iframe src="/own"></iframe>`,
  'templates/page.liquid': '<h1>{{ page.title }}</h1>{{ page.content }}',
  'templates/404.liquid': 'Not here',
});
const LOCKED = {
  'layout/theme.liquid': '<html><head><title>x</title></head><body>{{ content_for_layout }}</body></html>',
  'templates/password.liquid': `Soon <iframe src="${FILM}"></iframe>`,
};
const store = (id, pages = {}) => ({
  storeId: id,
  theme,
  data: {
    shop: async () => ({ id, name: id, handle: id, domain: `${id}.test`, currency: 'EUR', enabledLocales: ['en', 'fr'], defaultLocale: 'en' }),
    settings: async () => ({}),
    pageByHandle: async (handle) => pages[handle] ?? null,
    policyByHandle: async (handle) => (handle === 'privacy-policy' ? { id: 'p', handle, title: 'Privacy', body: 'x' } : null),
    redirects: async () => [],
  },
});
const pixel = (more = {}) => ({ id: 'pxl_1', name: 'Counter', code: 'analytics.subscribe("page_viewed", () => {})', connected: true, purposes: ['analytics'], sellsData: false, version: 3, ...more });
const settings = (banner = {}, optOut = {}) => ({
  banner: { ...NO_PRIVACY.banner, ...banner }, optOut: { ...NO_PRIVACY.optOut, ...optOut }, version: 1,
});

function site({ privacy = {}, pages, ...options } = {}) {
  const stores = { 'a.test': store('a', pages), 'b.test': store('b') };
  return new StorefrontHandler({ resolve: async (host) => stores[host] ?? null }, {
    csp: { enabled: true, enforce: true },
    privacyFor: async (id) => privacy[id] ?? { settings: NO_PRIVACY, pixels: [] },
    // As the database answers it: only of the store that asks.
    pixelFor: async (id, wanted) => (id === 'a' && wanted === 'pxl_1' ? pixel() : null),
    ...options,
  });
}
const get = (handler, path = '/', more = {}) => {
  const [at, query = ''] = path.split('?');
  return handler.handle({ host: 'a.test', path: at, query, method: 'GET', ...more });
};
const factsOf = (body) => JSON.parse(/id="df-privacy">(.*?)<\/script>/.exec(body)[1]);

// ---- the page

test('a store that asks nothing serves the page exactly as it was', async () => {
  const [asked, plain] = await Promise.all([get(site()), get(site({ privacyFor: undefined }))]);
  const still = ({ body }) => body.replace(/[0-9a-f]{32}/g, '');
  assert.equal(still(asked), still(plain));
  assert.ok(asked.body.includes(`src="${FILM}"`));
});

test('the banner comes with the page, under its nonce, and frames of other sites wait', async () => {
  const { body, headers, nonce } = await get(site({ privacy: { a: { settings: settings({ on: true }), pixels: [] } } }));
  assert.ok(headers['content-security-policy'].includes(`'nonce-${nonce}'`));
  assert.ok(body.includes(`<script nonce="${nonce}" src="${VISITOR_SCRIPT.path}" defer></script></body>`), body);
  assert.ok(body.includes(`<iframe data-df-src="${FILM}">`));
  assert.ok(body.includes('<iframe src="/own">'), 'the store’s own frame asks nobody');
  const facts = factsOf(body);
  assert.deepEqual(facts.ask, ['EEA', 'GB', 'CH']);
  assert.equal(facts.policy, '/policies/privacy-policy');
  assert.equal(facts.words.accept, 'Accept all');
});

test('a merchant’s words cannot leave the block they are written in', async () => {
  const text = '</script><script>alert(1)</script>';
  const { body } = await get(site({ privacy: { a: { settings: settings({ on: true, text }), pixels: [] } } }));
  assert.ok(!body.includes('<script>alert'));
  assert.equal(factsOf(body).words.text, text);
});

test('one kept page serves everybody, each with a nonce of their own, and names nobody', async () => {
  const handler = site({ privacy: { a: { settings: settings({ on: true }), pixels: [pixel()] } }, pageCache: new MemoryPageCache() });
  const first = await get(handler);
  const second = await get(handler, '/', { cookies: 'df_privacy=1-000-1' });
  assert.deepEqual([first.headers['x-cache'], second.headers['x-cache']], ['miss', 'hit'], 'an answer keeps nobody out of the cache');
  assert.notEqual(first.nonce, second.nonce);
  assert.ok(second.body.includes(`<script nonce="${second.nonce}" src="/platform/`));
  assert.equal(second.headers['set-cookie'], undefined);
});

test('the page may frame its own host only where a pixel needs it', async () => {
  const policy = async (pixels) =>
    (await get(site({ privacy: { a: { settings: settings(), pixels } } }))).headers['content-security-policy'].match(/frame-src [^;]*/)[0];
  assert.ok(!(await policy([])).includes("'self'"));
  assert.ok((await policy([pixel()])).includes("'self'"));
});

test('the page never carries a pixel’s code', async () => {
  const { body } = await get(site({ privacy: { a: { settings: settings(), pixels: [pixel()] } } }));
  assert.ok(!body.includes('analytics.subscribe'));
  assert.deepEqual(factsOf(body).pixels, [{ src: '/platform/pixels/pxl_1?v=3', purposes: ['analytics'], sells: false }]);
});

test('a preview and the password page hold frames too, and tell no pixel', async () => {
  const privacy = { a: { settings: settings({ on: true }, { on: true, regions: ['*'] }), pixels: [pixel()] } };
  const asked = ({ body }) => {
    assert.ok(!body.includes(` src="${FILM}"`) && body.includes(`data-df-src="${FILM}"`), body);
    assert.deepEqual(factsOf(body).pixels, []);
    return factsOf(body);
  };
  const preview = { theme };
  assert.notEqual(asked(await get(site({ privacy, previewFor: async (_store, query) => (query === 'p' ? preview : null) }), '/?p')).out, null);

  const locked = new InMemoryThemeSource({ ...LOCKED });
  const closed = { ...store('a'), theme: locked };
  const handler = new StorefrontHandler({ resolve: async () => closed }, {
    csp: { enabled: true, enforce: true }, privacyFor: async () => privacy.a, pixelFor: async () => pixel(),
    accessFor: async () => ({ state: 'private', passwordHash: null, message: null }),
  });
  const facts = asked(await get(handler));
  assert.deepEqual([facts.out, facts.policy], [null, null], 'neither page can be opened here');
  const script = await get(handler, VISITOR_SCRIPT.path);
  assert.deepEqual([script.status, script.body], [200, VISITOR_SCRIPT.body]);
  assert.ok(!(await get(handler, '/platform/pixels/pxl_1?v=3')).body.includes('analytics.subscribe'));
});

test('the theme editor asks nothing', async () => {
  const { body } = await get(site({ privacy: { a: { settings: settings({ on: true }), pixels: [pixel()] } } }), '/', { designMode: true });
  assert.ok(!body.includes('df-privacy'));
  assert.ok(body.includes(`src="${FILM}"`));
});

test('the opt-out page is there while it is on, in the language of the address', async () => {
  const on = { a: { settings: settings({}, { on: true, text: 'Mine <b>\n\nTwo' }), pixels: [] } };
  const page = await get(site({ privacy: on }), '/pages/data-sharing-opt-out');
  assert.equal(page.status, 200);
  assert.match(page.body, /<p>Mine &lt;b&gt;<\/p><p>Two<\/p><div data-df-opt-out [^>]*><p role="status" data-df-said><\/p><noscript>/);
  assert.equal(factsOf(page.body).out.url, '/pages/data-sharing-opt-out');
  const french = await get(site({ privacy: on }), '/fr/pages/data-sharing-opt-out');
  assert.match(french.body, /Vos choix de confidentialité/);
  assert.equal((await get(site(), '/pages/data-sharing-opt-out')).status, 404);
});

test('a page the merchant wrote at that address keeps its words and gets the button', async () => {
  const pages = { 'data-sharing-opt-out': { id: 'own', handle: 'data-sharing-opt-out', title: 'My page', body: '<p>Own words</p>' } };
  const { body } = await get(site({ pages, privacy: { a: { settings: settings({}, { on: true }), pixels: [] } } }), '/pages/data-sharing-opt-out');
  assert.match(body, /My page.*<p>Own words<\/p><div data-df-opt-out /s);
  assert.match(body, /name="description" content="Own words"/, 'the page describes itself with its own words');
});

test('holding frames: however they are written, and quickly on a hostile page', () => {
  assert.equal(withFramesHeld('<IFRAME title=a SRC=//maps.test>'), '<IFRAME title=a data-df-src=//maps.test>');
  assert.equal(withFramesHeld('"<iframe src=\\"https:\\/\\/x.test\\">"'), '"<iframe data-df-src=\\"https:\\/\\/x.test\\">"');
  for (const own of ['<iframe src="/a">', '<iframe data-src="https://x.test">', '<iframe src="about:blank">', '<iframe']) {
    assert.equal(withFramesHeld(own), own);
  }
  for (const own of ['<object data="/a.pdf">', '<embed src="film.mp4">', '<iframe srcdoc="<p>Hello &amp; welcome</p>">', '<iframes src="https://x.test">', '<iframe src="?a=1:2">', '<iframe title="src=//x">']) {
    assert.equal(withFramesHeld(own), own);
  }
  for (const [written, held] of [
    ['<iframe title="a > b" src="https://x.test">', '<iframe title="a > b" data-df-src="https://x.test">'],
    ['<iframe src=" https://x.test">', '<iframe data-df-src=" https://x.test">'],
    ['<iframe src="ht\ntps://x.test">', '<iframe data-df-src="ht\ntps://x.test">'],
    ['<iframe src="&#104;ttps&colon;//x.test">', '<iframe data-df-src="&#104;ttps&colon;//x.test">'],
    ['<iframe src="\\\\x.test">', '<iframe data-df-src="\\\\x.test">'],
    ['<iframe/src="https:x.test">', '<iframe/data-df-src="https:x.test">'],
    ['<iframe allow="a"src=//x.test>', '<iframe allow="a"data-df-src=//x.test>'],
    ['<iframe data-note=\' src="//\' src="//x.test">', '<iframe data-note=\' src="//\' data-df-src="//x.test">'],
    ['<iframe src="//a.test" src="//b.test">', '<iframe data-df-src="//a.test" data-df-src="//b.test">'],
    ['<iframe srcdoc="<script src=//x.test></script>" src="/own">', '<iframe data-df-srcdoc="<script src=//x.test></script>" data-df-src="/own">'],
    ['<frame src="//x.test">', '<frame data-df-src="//x.test">'],
    ['<object data="//x.test"></object>', '<object data-df-data="//x.test"></object>'],
    ['<embed src="data:text/html,x">', '<embed data-df-src="data:text/html,x">'],
    ['"<iframe title=\\"a > b\\" src=\\"\\/\\/x.test\\">"', '"<iframe title=\\"a > b\\" data-df-src=\\"\\/\\/x.test\\">"'],
    [`'<iframe src="' + url + '">'`, `'<iframe data-df-src="' + url + '">'`],
    ['<iframe title="never closed> <iframe src=//x.test>', '<iframe title="never closed> <iframe data-df-src=//x.test>'],
  ]) assert.equal(withFramesHeld(written), held);
  const started = performance.now();
  withFramesHeld('<iframe '.repeat(100_000));
  withFramesHeld(`<iframe ${' src'.repeat(100_000)}>`);
  withFramesHeld('<iframe a=">" '.repeat(100_000));
  withFramesHeld(`${'<iframe a="x"> '.repeat(100_000)}<iframe b="`);
  withFramesHeld('<iframe a=\\" > '.repeat(100_000));
  withFramesHeld(`<iframe ${'a="x" '.repeat(100_000)}`);
  withFramesHeld(`<iframe src="${'&#1'.repeat(300_000)}">`);
  assert.ok(performance.now() - started < 1000);
});

// ---- the pixel's own document

test('a pixel is nobody’s page: sandboxed by itself, and only its own code runs', async () => {
  const { status, body, headers } = await get(site(), '/platform/pixels/pxl_1?v=3');
  assert.equal(status, 200);
  const policy = headers['content-security-policy'];
  assert.match(policy, /^sandbox allow-scripts; default-src 'none';/);
  assert.ok(!/unsafe|allow-same-origin/.test(policy));
  for (const [, script] of body.matchAll(/<script>(.*?)<\/script>/gs)) {
    assert.ok(policy.includes(`'sha256-${createHash('sha256').update(script).digest('base64')}'`));
  }
  assert.equal(headers['cache-control'], 'private, max-age=31536000, immutable');
  // A page that names an earlier version knew other rules about consent.
  for (const old of ['?v=2', '?v=03', '']) assert.equal((await get(site(), `/platform/pixels/pxl_1${old}`)).status, 404, old);
});

test('a pixel is served by its own store, while it is connected', async () => {
  assert.equal((await get(site(), '/platform/pixels/pxl_1?v=3', { host: 'b.test' })).status, 404);
  assert.equal((await get(site({ pixelFor: async () => pixel({ connected: false }) }), '/platform/pixels/pxl_1?v=3')).status, 404);
  for (const path of ['/platform/pixels/', '/platform/pixels/a/b', '/platform/pixels/%2e%2e', '/platform/else']) {
    assert.equal((await get(site(), path)).status, 404, path);
  }
});

test('the script is one file for everybody, kept for good under its own version', async () => {
  const { body, headers } = await get(site(), VISITOR_SCRIPT.path);
  assert.match(headers['cache-control'], /^public.*immutable$/);
  assert.match(headers['content-type'], /^text\/javascript/);
  assert.equal(body, VISITOR_SCRIPT.body);
  assert.match((await get(site(), '/platform/visitor-privacy.js?v=old')).headers['cache-control'], /must-revalidate/);
});

// ---- in the browser

/** Enough of a page for the script: what it makes, what it sets, and what it adds. */
function visit(facts, { zone = 'Europe/Paris', cookie = '', signal = false, frames = [], form = null } = {}) {
  const made = [];
  const element = (tag) => {
    const one = {
      tag, attributes: {}, children: [], listeners: {}, style: {}, hidden: false, isConnected: true, open: false,
      setAttribute: (name, value) => { one.attributes[name] = String(value); },
      getAttribute: (name) => one.attributes[name] ?? null,
      removeAttribute: (name) => { delete one.attributes[name]; },
      addEventListener: (name, act) => { one.listeners[name] = act; },
      append: (...more) => one.children.push(...more), prepend: (...more) => one.children.unshift(...more),
      remove: () => { one.isConnected = false; }, attachShadow: () => element('shadow'),
      showModal: () => { one.open = true; }, close: () => { one.open = false; },
      set src(value) { one.attributes.src = value; }, get outerHTML() { return `<${tag}>`; },
    };
    made.push(one);
    return one;
  };
  const held = frames.map((address) => Object.assign(element('iframe'), { attributes: { 'data-df-src': address } }));
  const window = { addEventListener() {} };
  const document = {
    cookie, title: 't', referrer: 'https://other.test/a?secret=1', body: element('body'), createElement: element,
    getElementById: () => ({ textContent: JSON.stringify(facts) }),
    querySelector: (wanted) => (wanted === '[data-df-opt-out]' ? form : null), addEventListener() {}, dispatchEvent() {}, currentScript: { nonce: 'n' },
    documentElement: { querySelectorAll: () => held },
  };
  const Dates = { DateTimeFormat: () => ({ resolvedOptions: () => ({ timeZone: zone }) }) };
  new Function('window', 'document', 'location', 'navigator', 'history', 'MutationObserver', 'MessageChannel', 'CustomEvent', 'Intl', VISITOR_SCRIPT.body)(
    window, document, new URL('https://a.test/x?token=1&utm_source=mail'), { globalPrivacyControl: signal }, { replaceState() {} },
    class { observe() {} }, class { port1 = { postMessage: (event) => window.told.push(event) }; port2 = {}; }, class {}, Dates,
  );
  window.told = [];
  const running = () => made.filter((one) => one.attributes.sandbox && one.isConnected);
  return {
    window, document, held, running,
    asked: () => made.some((one) => one.tag === 'section' && !one.hidden),
    press: (words) => made.find((one) => one.tag === 'button' && one.textContent === words).listeners.click(),
    links: () => made.filter((one) => one.tag === 'a').map((one) => one.textContent),
  };
}
const WORDS = Object.fromEntries(['accept', 'decline', 'manage', 'save', 'close', 'choices', 'out.link', 'text', 'title'].map((name) => [name, name]));
const facts = (more = {}) => ({ ask: ['EEA'], position: 'bottom', scheme: 'light', policy: null, out: null, page: 'index', words: WORDS, pixels: [{ src: '/p', purposes: ['analytics'], sells: false }], ...more });

test('a visitor in a chosen region is asked, and nothing loads before the answer', () => {
  const v = visit(facts(), { frames: [FILM] });
  assert.equal(v.asked(), true);
  assert.equal(v.running().length, 0);
  assert.equal(v.held[0].attributes.src, undefined);
  v.press('accept');
  assert.equal(v.asked(), false);
  assert.equal(v.running().length, 1);
  assert.equal(v.running()[0].attributes.sandbox, 'allow-scripts');
  assert.equal(v.running()[0].attributes.referrerpolicy, 'no-referrer', 'or the frame reads the whole address of the page');
  assert.equal(v.held[0].attributes.src, FILM);
  assert.match(v.document.cookie, /^__Host-df_privacy=1-111-0; path=\/; max-age=31536000; samesite=lax; secure$/);
});

test('what was held to be safe and is the store’s own opens at once', () => {
  const v = visit(facts(), { frames: ['https://a.test/map', '/own', FILM, '//a.test.evil.test/', 'data:text/html,x'] });
  assert.deepEqual(v.held.map((one) => one.attributes.src), ['https://a.test/map', '/own', undefined, undefined, undefined]);
});

test('declined stays declined on the next page, and an answer taken back stops what ran', () => {
  const v = visit(facts());
  v.press('decline');
  assert.equal(v.running().length, 0);
  const next = visit(facts(), { cookie: '__Host-df_privacy=1-000-0', frames: [FILM] });
  assert.equal(next.asked(), false);
  assert.equal(next.running().length + Number('src' in next.held[0].attributes), 0);
  assert.deepEqual(next.links(), ['choices'].concat(next.links().filter((name) => name !== 'choices')));
  const back = visit(facts(), { cookie: '__Host-df_privacy=1-111-0' });
  assert.equal(back.running().length, 1);
  back.press('decline');
  assert.equal(back.running().length, 0);
});

test('a cookie that is not one of ours is no answer', () => {
  for (const cookie of ['__Host-df_privacy=1-11-0', '__Host-df_privacy=yes', 'x__Host-df_privacy=1-111-0', 'df_privacy=1-111-0']) {
    assert.equal(visit(facts(), { cookie }).asked(), true, cookie);
  }
});

test('where a visitor is: old names count, elsewhere is not asked, unknown is', () => {
  for (const [zone, regions, asked] of [
    ['Europe/Paris', ['EEA'], true], ['Atlantic/Reykjavik', ['EEA'], true], ['Europe/London', ['EEA'], false],
    ['Europe/London', ['GB'], true], ['Asia/Calcutta', ['IN'], true], ['America/Indiana/Knox', ['US'], true],
    ['America/New_York', ['EEA', 'GB'], false], ['America/New_York', ['*'], true],
    ['UTC', ['EEA'], true], ['Etc/GMT+3', ['EEA'], true], ['', ['EEA'], true],
  ]) {
    assert.equal(visit(facts({ ask: regions }), { zone }).asked(), asked, `${zone} in ${regions}`);
  }
  assert.equal(visit(facts(), { zone: 'America/New_York' }).running().length, 1, 'nobody is asked there, so nothing waits');
});

test('with the banner off nobody was asked, so what needs permission does not load', () => {
  const needs = visit(facts({ ask: null }), { zone: 'America/New_York' });
  assert.deepEqual([needs.asked(), needs.running().length], [false, 0]);
  assert.equal(visit(facts({ ask: null, pixels: [{ src: '/p', purposes: [], sells: false }] })).running().length, 1);
});

test('an opt-out, or the browser’s signal, stops marketing and sold data and nothing else', () => {
  const pixels = [
    { src: '/count', purposes: ['analytics'], sells: false },
    { src: '/ads', purposes: ['marketing'], sells: false },
    { src: '/sold', purposes: [], sells: true },
  ];
  const seen = (more) => visit(facts({ pixels, out: { regions: ['US'], url: '/o' } }), { zone: 'America/New_York', ...more });
  const running = (v) => v.running().map((one) => one.attributes.src);
  assert.deepEqual(running(seen()), ['/count', '/ads', '/sold']);
  assert.ok(seen().links().includes('out.link'));
  assert.deepEqual(running(seen({ cookie: '__Host-df_privacy=1-x-1' })), ['/count']);
  assert.deepEqual(running(seen({ signal: true })), ['/count']);
  assert.equal(seen({ cookie: '__Host-df_privacy=1-111-1' }).window.customerPrivacy.optedOut(), true);
});

test('the opt-out page has one button, which takes the choice back again', () => {
  const page = (more) => {
    const said = { textContent: '', after: (button) => { said.button = button; } };
    const form = { dataset: { do: 'out', undo: 'back', done: 'done' }, querySelector: () => said };
    return { said, v: visit(facts({ ask: null, out: { regions: ['US'], url: '/o' } }), { form, zone: 'America/New_York', ...more }) };
  };
  const { said, v } = page();
  assert.deepEqual([said.textContent, said.button.textContent], ['', 'out']);
  said.button.listeners.click();
  assert.deepEqual([said.textContent, said.button.textContent, v.window.customerPrivacy.optedOut()], ['done', 'back', true]);
  assert.match(v.document.cookie, /=1-x-1;/);
  said.button.listeners.click();
  assert.deepEqual([said.textContent, said.button.textContent, v.window.customerPrivacy.optedOut()], ['', 'out', false]);
  const signalled = page({ signal: true }).said;
  assert.equal(signalled.button, undefined, 'a signal is not this page’s to take back');
});

test('what a pixel is told holds no secret of the address', () => {
  const v = visit(facts(), { cookie: '__Host-df_privacy=1-111-0' });
  const [frame] = v.running();
  const sent = [];
  frame.contentWindow = { postMessage: (word, to, ports) => sent.push([word, to, ports.length]) };
  frame.listeners.load();
  assert.deepEqual(sent, [['events', '*', 1]]);
  const [event] = v.window.told;
  assert.equal(event.name, 'page_viewed');
  assert.deepEqual(event.data.page, { type: 'index', url: 'https://a.test/x?utm_source=mail', title: 't', referrer: 'https://other.test/a' });
});

test('every zone belongs to one region, and only known regions can be chosen', () => {
  const zones = Object.values(REGION_ZONES).flatMap((list) => list.split(' ').flatMap((area) => {
    const cut = area.indexOf('/');
    return area.slice(cut + 1).split(',').map((city) => `${area.slice(0, cut)}/${city}`);
  }));
  assert.equal(new Set(zones).size, zones.length);
  assert.ok(zones.includes('Europe/Zagreb') && zones.every((zone) => /^\w+\/[\w/-]+$/.test(zone)));
  assert.deepEqual(regionsOf(['GB', 'GB', 'CH']), ['GB', 'CH']);
  assert.deepEqual(regionsOf(['GB', '*']), ['*']);
  for (const wrong of ['GB', ['XX'], ['toString'], null]) assert.equal(regionsOf(wrong), null);
});

// ---- saving

function privacyService(stored = null) {
  const state = { stored, changed: 0 };
  return {
    state,
    service: new PrivacyService({
      read: async () => state.stored,
      write: async (next) => { if ((state.stored?.version ?? 0) !== next.version - 1) return false; state.stored = next; return true; },
      changed: async () => { state.changed += 1; },
    }),
  };
}
const refusal = (reason, pointer) => (error) => {
  assert.deepEqual([error.reason, error.pointer], [reason, pointer]);
  return true;
};

test('a store starts with nothing on, and each part is saved without touching the other', async () => {
  const { service, state } = privacyService();
  assert.deepEqual(await service.get(), NO_PRIVACY);
  await service.save({ banner: { on: true, regions: ['GB'], title: '  Hello \n there ', position: 'bottom-left' }, expectedVersion: 0 });
  const saved = await service.save({ optOut: { on: true, text: 'a\r\n\r\nb' }, expectedVersion: 1 });
  assert.deepEqual(saved.banner, { ...NO_PRIVACY.banner, on: true, regions: ['GB'], title: 'Hello there', position: 'bottom-left' });
  assert.deepEqual([saved.optOut.text, saved.version, state.changed], ['a\n\nb', 2, 2]);
});

test('what cannot be is refused, and nothing is written', async () => {
  const { service, state } = privacyService();
  for (const [input, reason, pointer] of [
    [{ banner: { on: true, regions: [] } }, 'privacy.error.regions', 'regions'],
    [{ banner: { regions: ['Mars'] } }, 'privacy.error.regions', 'regions'],
    [{ banner: { title: 'x'.repeat(81) } }, 'privacy.error.titleLong', 'title'],
    [{ optOut: { text: 'x'.repeat(4001) } }, 'privacy.error.textLong', 'text'],
    [{ banner: { position: 'top' } }, 'privacy.error.choice', undefined],
    [{ banner: { on: 'yes' } }, 'privacy.error.choice', undefined],
    [{ expectedVersion: 4 }, 'privacy.error.changed', undefined],
  ]) await assert.rejects(service.save(input), refusal(reason, pointer));
  assert.equal(state.stored, null);
});

function pixelService() {
  const rows = new Map();
  return {
    rows,
    service: new PixelService({
      newId: () => `pxl_${rows.size + 1}`,
      all: async () => [...rows.values()], byId: async (id) => rows.get(id) ?? null,
      insert: async (one) => { rows.set(one.id, one); },
      update: async (next) => { if (rows.get(next.id).version !== next.version - 1) return false; rows.set(next.id, next); return true; },
      remove: async (id) => { rows.delete(id); }, changed: async () => {},
    }),
  };
}

test('a new pixel asks for permission and is not connected', async () => {
  const { service } = pixelService();
  const made = await service.create({ name: ' Counter ' });
  assert.deepEqual([made.name, made.connected, made.purposes, made.sellsData], ['Counter', false, ['analytics', 'marketing'], true]);
  await assert.rejects(service.create({ name: 'counter' }), refusal('pixel.error.nameTaken', 'name'));
  await assert.rejects(service.create({ name: ' ' }), refusal('pixel.error.nameMissing', 'name'));
});

test('code that could not run is refused, and never run to find out', async () => {
  const { service } = pixelService();
  const { id } = await service.create({ name: 'One' });
  for (const [code, reason] of [
    ['<script>x()</script>', 'pixel.error.codeTags'], ['x // </ScRiPt>', 'pixel.error.codeTags'], ['<!-- x', 'pixel.error.codeTags'],
    ['let a;\nlet 1', 'pixel.error.codeBroken'], ['x'.repeat(50_001), 'pixel.error.codeLong'],
  ]) await assert.rejects(service.save(id, { code }), refusal(reason, 'code'));
  await assert.rejects(service.save(id, { code: 'a\n(' }), (error) => error.params.line === 2);
  await assert.rejects(service.save(id, { connected: true }), refusal('pixel.error.codeMissing', 'code'));
  const saved = await service.save(id, { code: 'globalThis.ranHere = true;\r\n// end', connected: true, purposes: [] });
  assert.equal(globalThis.ranHere, undefined);
  assert.ok(!saved.code.includes('\r'), 'as a browser reads it, or the hash is of something else');
  assert.ok(pixelDocument(saved).body.endsWith('// end\n</script>'));
  await assert.rejects(service.save(id, { purposes: ['spying'] }), refusal('pixel.error.purposes', 'purposes'));
  await assert.rejects(service.save(id, { name: 'x', expectedVersion: 1 }), refusal('pixel.error.changed', undefined));
  await assert.rejects(service.save('pxl_9', {}), (error) => error.status === 404);
});
