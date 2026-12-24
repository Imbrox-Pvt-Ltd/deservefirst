/**
 * Web · tests/forwarded-headers.test.mjs
 * Over a real socket: what a visitor writes about themselves is not believed,
 * and what the API is told about them is the truth.
 * Layer: web (tests).
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { after, test } from 'node:test';

import { api, source } from './mount.mjs';

const FORGED = {
  'x-forwarded-for': '203.0.113.9', 'x-forwarded-proto': 'https',
  'x-forwarded-host': 'evil.test', 'x-forwarded-port': '1',
};
const server = createServer((request, response) => response.end(JSON.stringify(request.headers)));
await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
after(() => server.close());

const { Server } = createRequire(import.meta.url)('node:http');
const untouched = Server.prototype.emit;
const visit = async (trusted) => {
  Server.prototype.emit = untouched;
  process.env.TRUSTED_PROXIES = trusted;
  source('lib/forwarded-headers.ts').settleForwardedHeaders();
  const headers = await (await fetch(`http://127.0.0.1:${server.address().port}`, { headers: FORGED })).json();
  return Object.keys(FORGED).map((name) => headers[name]);
};

test('forwarded headers from a peer nobody named are replaced or removed', async () => {
  for (const setting of ['', '10.0.0.0/8']) {
    assert.deepEqual(await visit(setting), ['127.0.0.1', undefined, undefined, undefined]);
  }
});

test('from a named proxy they stand', async () => {
  assert.deepEqual(await visit('127.0.0.1'), ['203.0.113.9', 'https', 'evil.test', '1']);
});

test('a browser’s name is left alone, and one no browser has is cut', async () => {
  await visit('');
  const seen = async (agent) =>
    (await (await fetch(`http://127.0.0.1:${server.address().port}`, { headers: { 'user-agent': agent } })).json())['user-agent'];
  const real = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
  assert.equal(await seen(real), real);
  assert.equal((await seen('a-'.repeat(6_000))).length, 1_000);
});

test('the API is told who is visiting, by both ways of asking it', async () => {
  createRequire(import.meta.url)('next/headers').headers = async () => new Headers({ 'x-forwarded-for': '203.0.113.9', 'user-agent': 'A browser' });
  const told = [];
  api(() => ({ methods: [] }));
  const send = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    const sent = new Headers(init?.headers);
    told.push(`${sent.get('x-forwarded-for')} ${sent.get('user-agent')}`);
    return send(url, init);
  };
  await source('lib/api.ts').apiFetch('/products');
  await source('lib/auth-call.ts').askAuth('/auth/login', { body: {} });
  await source('lib/sign-in-methods.ts').signInOffer('login', 'store');
  assert.deepEqual(told, Array(3).fill('203.0.113.9 A browser'));
});

test('it is told so too when a refusal has to be put in the reader’s language', async () => {
  const next = createRequire(import.meta.url)('next/headers');
  const { SESSION_COOKIE } = source('lib/auth-entry.ts');
  next.headers = async () => new Headers({ 'x-forwarded-for': '203.0.113.9', 'user-agent': 'A browser' });
  next.cookies = async () => ({ get: (name) => (name === SESSION_COOKIE ? { value: 's' } : undefined) });
  const told = [];
  const before = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    const sent = new Headers(init?.headers);
    told.push(`${new URL(url).pathname.split('/').slice(2).join('/')} ${sent.get('x-forwarded-for')} ${sent.get('user-agent')}`);
    return String(url).endsWith('/auth/session')
      ? Response.json({ data: { locale: 'fr' }, errors: [] })
      : Response.json({ data: null, errors: [{ code: 'invalid', detail: 'x' }] }, { status: 422 });
  };
  try {
    await assert.rejects(source('lib/api.ts').apiFetch('/products'));
  } finally {
    globalThis.fetch = before;
  }
  assert.deepEqual(told, ['products 203.0.113.9 A browser', 'auth/session 203.0.113.9 A browser']);
});
