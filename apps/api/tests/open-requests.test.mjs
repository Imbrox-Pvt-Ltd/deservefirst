/**
 * apps/api · tests/open-requests.test.mjs
 * A handler ends when its visitor hangs up, so that nothing waits for it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import net from 'node:net';
import { Readable } from 'node:stream';
import { after, before, test } from 'node:test';

import Fastify from 'fastify';

import { OpenRequests } from '../dist/core/http/open-requests.js';

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const app = Fastify();
const open = new OpenRequests();
let ended = 0;

before(async () => {
  open.watch(app.server);
  app.addHook('onRoute', (route) => { route.handler = open.following(route.handler); });
  const endless = () => Readable.from((async function* () { for (;;) { yield 'x'.repeat(1000); await wait(5); } })());
  app.get('/returned', async (_request, reply) => reply.type('text/plain').send(endless()));
  app.get('/awaited', async (_request, reply) => {
    try { await reply.type('text/plain').send(endless()); } finally { ended += 1; }
  });
  app.get('/slow', async (_request, reply) => { await wait(100); return reply.send('late'); });
  app.get('/plain', async (_request, reply) => reply.send('here'));
  await app.listen({ port: 0, host: '127.0.0.1' });
});
after(() => app.close());

const hangUpOn = async (path) => {
  const socket = net.connect(app.server.address().port, '127.0.0.1');
  socket.on('error', () => {});
  socket.write(`GET ${path} HTTP/1.1\r\nhost: here\r\n\r\n`);
  await wait(50);
  assert.equal(open.atWork, 1, `${path} is being answered`);
  socket.destroy();
  await wait(150);
};

test('a visitor who hangs up ends the handler, and what follows its reply runs', async () => {
  for (const path of ['/returned', '/awaited', '/slow']) {
    await hangUpOn(path);
    assert.equal(open.atWork, 0, path);
  }
  assert.equal(ended, 1);
});

test('an answer that arrives whole is as before', async () => {
  const answer = await app.inject('/plain');
  assert.equal(answer.body, 'here');
  await wait(20);
  assert.equal(open.atWork, 0);
});
