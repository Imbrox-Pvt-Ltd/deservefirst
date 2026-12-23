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

test('the API is told who is visiting, by both ways of asking it', async () => {
  createRequire(import.meta.url)('next/headers').headers = async () => new Headers({ 'x-forwarded-for': '203.0.113.9' });
  const told = [];
  api(() => ({ methods: [] }));
  const send = globalThis.fetch;
  globalThis.fetch = (url, init) => {
    told.push(new Headers(init?.headers).get('x-forwarded-for'));
    return send(url, init);
  };
  await source('lib/api.ts').apiFetch('/products');
  await source('lib/auth-call.ts').askAuth('/auth/login', { body: {} });
  await source('lib/sign-in-methods.ts').signInMethods('login', 'store');
  assert.deepEqual(told, ['203.0.113.9', '203.0.113.9', '203.0.113.9']);
});
