/**
 * Storefront · tests/render-guard.test.mjs
 * When a template is rested, when it is tried again, and what stands in for it.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { FULL_SURFACE, RenderGuard } from '../../../dist/storefront/domain/index.js';
import { RenderIsolation } from '../../../dist/storefront/api/index.js';
import { MemoryPageCache } from '../../../dist/storefront/infrastructure/index.js';

const problem = {
  storeId: 's1', versionRef: 'v1', template: 'sections/slow.liquid', where: null, reason: 'time',
};

test('three strikes rest a template, one attempt follows, and each rest is longer', () => {
  let now = 1_000_000;
  const guard = new RenderGuard(() => now);
  guard.strike('k', problem);
  guard.strike('k', problem);
  assert.equal(guard.resting('k'), null, 'two are an accident');
  guard.strike('k', problem);
  assert.equal(guard.resting('k').template, 'sections/slow.liquid');
  assert.equal(guard.secondsLeft('k'), 30);

  now += 30_001;
  assert.equal(guard.resting('k'), null, 'one attempt');
  assert.ok(guard.resting('k'), 'and only one');
  guard.strike('k', problem);
  assert.equal(guard.secondsLeft('k'), 60);

  now += 60_001;
  assert.equal(guard.resting('k'), null);
  guard.passed('k');
  assert.equal(guard.resting('k'), null);
  assert.deepEqual(guard.problemsOf('s1'), [], 'a page that rendered has nothing to report');
});

test('strikes an hour apart rest nothing', () => {
  let now = 0;
  const guard = new RenderGuard(() => now);
  for (let index = 0; index < 6; index++) {
    guard.strike('k', problem);
    now += 61_000;
  }
  assert.equal(guard.resting('k'), null);
});

test('a merchant sees their own problems only', () => {
  const guard = new RenderGuard();
  guard.strike('k', problem);
  assert.equal(guard.problemsOf('s1').length, 1);
  assert.deepEqual(guard.problemsOf('s2'), []);
});

// --- what a visitor gets ------------------------------------------------------

const LIMITED = { kind: 'limited', reason: 'time', template: 'sections/slow.liquid', where: 'snippets/x.liquid:2' };
const page = (body, extra = {}) => ({
  kind: 'done',
  response: {
    status: 200,
    headers: { 'content-type': 'text/html', 'content-security-policy': "script-src 'nonce-abc123'" },
    body: `<script nonce="abc123"></script>${body}`,
    cacheKey: '/',
    cacheVary: [],
    nonce: 'abc123',
    ...extra,
  },
});
const job = (extra = {}) => ({
  kind: 'page', storeId: 's1', themeVersion: 'v1', closed: false, visited: false, passwordMessage: null, passwordSet: false, surface: FULL_SURFACE, epoch: 0,
  preview: null, input: { host: 'h', path: '/', query: '', method: 'GET' }, path: '/', ...extra,
});
const context = (extra = {}) => ({ locale: async () => 'en', stillPublic: async () => true, ...extra });

function isolationOf(outcomes) {
  const asked = [];
  const isolation = new RenderIsolation(
    { render: (job) => (asked.push(job), Promise.resolve(outcomes.shift())) },
    new MemoryPageCache(),
  );
  return { isolation, asked };
}

test('the last good page stands in, with a nonce of its own', async () => {
  const { isolation } = isolationOf([page('GOOD'), LIMITED]);
  await isolation.render(job(), context());
  const shown = await isolation.render(job({ themeVersion: 'v2' }), context());
  assert.equal(shown.status, 200);
  assert.match(shown.body, /GOOD/);
  assert.equal(shown.headers['cache-control'], 'no-store');
  assert.ok(!shown.body.includes('abc123'));
  assert.ok(shown.body.includes(`nonce="${shown.nonce}"`));
  assert.ok(shown.headers['content-security-policy'].includes(shown.nonce));
});

test('nor is it the page of another address', async () => {
  const { isolation } = isolationOf([page('ONE', { cacheVary: ['a', 'b'] }), page('BARE', { cacheVary: ['a'] }), LIMITED, LIMITED]);
  const at = (query) => isolation.render(job({ input: { host: 'h', path: '/', query, method: 'GET' } }), context());
  await at('a=1');
  await at('');
  assert.equal((await at('a=1&b=2')).status, 503);
  assert.match((await at('a=1')).body, /ONE/);
});

test('with none, an honest error that says nothing about the theme', async () => {
  const { isolation } = isolationOf([LIMITED]);
  const shown = await isolation.render(job(), context({ locale: async () => 'fr' }));
  assert.equal(shown.status, 503);
  assert.equal(shown.headers['retry-after'], '30');
  assert.match(shown.body, /lang="fr"[\s\S]*Veuillez réessayer/);
  assert.doesNotMatch(shown.body, /liquid/);
});

test('a page is never brought back once its content was withdrawn', async () => {
  const changed = isolationOf([page('OLD'), LIMITED]).isolation;
  await changed.render(job(), context());
  await changed.forgetPages('s1');
  assert.equal((await changed.render(job(), context())).status, 503);

  const gone = isolationOf([page('OLD'), LIMITED]).isolation;
  await gone.render(job(), context());
  assert.equal((await gone.render(job(), context({ stillPublic: async () => false }))).status, 503);
});

test('a page overtaken by a change is not kept as if it came after', async () => {
  let finish;
  const outcomes = [new Promise((done) => (finish = done)), Promise.resolve(LIMITED)];
  const isolation = new RenderIsolation({ render: () => outcomes.shift() }, new MemoryPageCache());
  const slow = isolation.render(job(), context());
  await isolation.forgetPages('s1');
  finish(page('WITHDRAWN'));
  assert.match((await slow).body, /WITHDRAWN/);
  assert.equal((await isolation.render(job(), context())).status, 503);
});

test('a page withdrawn while it was being checked is not shown', async () => {
  const { isolation } = isolationOf([page('OLD'), LIMITED]);
  const before = Date.now();
  await isolation.render(job(), context());
  let asked;
  const shown = await isolation.render(job(), context({
    stillPublic: async (since) => ((asked = since), await isolation.forgetPages('s1'), true),
  }));
  assert.equal(shown.status, 503);
  assert.ok(asked.getTime() >= before && asked.getTime() <= Date.now(), 'asked about when the page was made');
});

for (const [name, first, second] of [
  ['a private store', {}, { closed: true }],
  ['a visitor who typed the password', {}, { visited: true }],
  ['a preview', {}, { preview: 'theme' }],
  ['a form that came back with errors', {}, { formState: { errors: {} } }],
  ['another set of modules', {}, { surface: { ...FULL_SURFACE, catalog: false } }],
]) {
  test(`the kept page is not shown for ${name}`, async () => {
    const { isolation } = isolationOf([page('KEPT'), LIMITED]);
    await isolation.render(job(first), context());
    assert.doesNotMatch((await isolation.render(job(second), context())).body, /KEPT/);
  });
}

for (const [name, extra, response] of [
  ['a page made for a preview', { preview: 'theme' }, {}],
  ['a page made for a signed-in visitor', { input: { ...job().input, hasSession: true } }, {}],
  ['a page that read a visitor’s own data', {}, { cacheKey: null }],
  ['a password page', { closed: true }, {}],
  ['a page behind a password', { visited: true }, {}],
]) {
  test(`${name} is never kept`, async () => {
    const { isolation } = isolationOf([page('SECRET', response), LIMITED]);
    await isolation.render(job(extra), context());
    assert.doesNotMatch((await isolation.render(job(), context())).body, /SECRET/);
  });
}

test('a preview names the file; the editor is never rested', async () => {
  const { isolation, asked } = isolationOf(Array.from({ length: 6 }, () => LIMITED));
  const editing = job({ preview: 'theme', input: { ...job().input, designMode: true } });
  for (let index = 0; index < 5; index++) {
    const shown = await isolation.render(editing, context());
    assert.match(shown.body, /sections\/slow\.liquid took too long[\s\S]*snippets\/x\.liquid:2/);
  }
  assert.equal(asked.length, 5);
});

test('a rested template costs nothing, and a new version is tried at once', async () => {
  const { isolation, asked } = isolationOf([LIMITED, LIMITED, LIMITED, page('FIXED')]);
  for (let index = 0; index < 5; index++) await isolation.render(job(), context());
  assert.equal(asked.length, 3);
  const fixed = await isolation.render(job({ themeVersion: 'v2' }), context());
  assert.match(fixed.body, /FIXED/);
});

test('being busy is nobody’s fault', async () => {
  const { isolation, asked } = isolationOf(Array.from({ length: 5 }, () => ({ kind: 'busy' })));
  for (let index = 0; index < 5; index++) {
    assert.equal((await isolation.render(job(), context())).status, 503);
  }
  assert.equal(asked.length, 5);
  assert.deepEqual(isolation.problemsOf('s1'), []);
});
