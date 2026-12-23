/**
 * Core · tests/broken-request.test.mjs
 * A request that cannot be read is answered with a page a person can read.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import { test } from 'node:test';

import { answerBrokenRequest, plainPage } from '../../../dist/core/http/index.js';

const words = { page: (status, language) => plainPage(language ?? '', `Could not read it (${status})`, 'Home') };

async function send(text) {
  const server = createServer((_request, response) => response.end('fine'));
  server.on('clientError', answerBrokenRequest(words));
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    return await new Promise((done, failed) => {
      let said = '';
      const socket = connect(server.address().port, '127.0.0.1', () => socket.write(text));
      socket.on('data', (chunk) => (said += chunk));
      socket.on('end', () => done(said));
      socket.on('error', failed);
    });
  } finally {
    server.close();
  }
}

test('headers past the limit get a 431 page', async () => {
  const said = await send(`GET /${'x'.repeat(20_000)} HTTP/1.1\r\nhost: a.test\r\n\r\n`);
  assert.match(said, /^HTTP\/1\.1 431 /);
  assert.match(said, /content-type: text\/html/);
  assert.match(said, /<h1>Could not read it \(431\)<\/h1>/);
});

test('what is not HTTP gets a 400 page, and its own words are not repeated', async () => {
  const said = await send('GET /<script>alert(1)</script> nonsense\r\n\r\n');
  assert.match(said, /^HTTP\/1\.1 400 /);
  assert.ok(!said.includes('<script>'));
});

test('the page is escaped', () => {
  const page = plainPage('"><b>', '<i>', '&');
  assert.ok(!page.includes('<b>') && !page.includes('<i>'));
});
