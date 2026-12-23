/**
 * Core · tests/guarded-request.test.mjs
 * The address that was checked is the address that is connected to.
 *
 * Against real sockets. The name lookup is the one thing replaced, because the
 * attack is a name server that answers differently the second time.
 * Layer: core (tests).
 */

import { strict as assert } from 'node:assert';
import { createServer } from 'node:http';
import { createServer as createTlsServer } from 'node:tls';
import { test } from 'node:test';

import { BlockedTargetError, guardedRequest, loopbackAllowed } from '../../../dist/core/net/index.js';

const answering = (...answers) => {
  const resolve = (_name, _options, done) => {
    const answer = answers[Math.min(resolve.calls, answers.length - 1)];
    resolve.calls += 1;
    done(null, answer.map((address) => ({ address, family: address.includes(':') ? 6 : 4 })));
  };
  resolve.calls = 0;
  return resolve;
};
const listening = async (server, run) => {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  try {
    return await run(server.address().port);
  } finally {
    server.close();
  }
};
const send = (url, options) =>
  guardedRequest(new URL(url), { method: 'POST', headers: {}, body: 'x', timeoutMs: 1500, ...options });

test('one lookup, and the connection goes to what it answered', async () => {
  const seen = [];
  const server = createServer((request, response) => {
    seen.push(request.headers.host);
    response.end();
  });
  await listening(server, async (port) => {
    // Loopback stands in for the public address; a second lookup would be refused.
    const resolve = answering(['127.0.0.1'], ['10.0.0.5']);
    const response = await send(`http://shop.example.com:${port}/`, { allowLoopback: true, resolve });
    response.resume();
    assert.equal(response.statusCode, 200);
    assert.equal(resolve.calls, 1);
    assert.deepEqual(seen, [`shop.example.com:${port}`], 'the name still travels as the Host');
  });
});

test('over TLS the name is still the one the certificate is checked for', async () => {
  let asked = null;
  const server = createTlsServer({ SNICallback: (name, done) => { asked = name; done(new Error('no certificate')); } });
  server.on('tlsClientError', () => {});
  await listening(server, async (port) => {
    const resolve = answering(['127.0.0.1']);
    await assert.rejects(send(`https://shop.example.com:${port}/`, { allowLoopback: true, resolve }));
    assert.equal(asked, 'shop.example.com');
  });
});

test('any refused answer refuses the name, in either order and family', async () => {
  for (const answer of [
    ['127.0.0.1'], ['93.184.216.34', '192.168.1.1'], ['100.64.0.1'], ['169.254.169.254'], ['224.0.0.1'],
    ['::1'], ['::ffff:7f00:1'], ['fe80::1'], ['fd00::1'], ['ff02::1'], ['64:ff9b::a00:1'], ['2002:7f00:1::'],
  ]) {
    await assert.rejects(
      send('https://shop.example.com/', { resolve: answering(answer) }),
      BlockedTargetError,
      answer.join(),
    );
  }
});

test('allowing this machine does not allow its network', async () => {
  for (const address of ['10.0.0.5', '169.254.169.254', '::ffff:c0a8:101']) {
    await assert.rejects(
      send('http://shop.example.com/', { allowLoopback: true, resolve: answering([address]) }),
      BlockedTargetError,
    );
  }
});

test('a redirect is handed back, not followed', async () => {
  let requests = 0;
  const server = createServer((_request, response) => {
    requests += 1;
    response.writeHead(302, { location: '/again' }).end();
  });
  await listening(server, async (port) => {
    const response = await send(`http://127.0.0.1:${port}/`, { allowLoopback: true });
    response.resume();
    assert.deepEqual([response.statusCode, requests], [302, 1]);
  });
});

test('a server that never answers is given up on', async () => {
  await listening(createServer(() => {}), async (port) => {
    await assert.rejects(
      send(`http://127.0.0.1:${port}/`, { allowLoopback: true, timeoutMs: 200 }),
      /did not answer/,
    );
  });
});

test('the development setting is explicit, and production ignores it', () => {
  assert.equal(loopbackAllowed('development', 'true'), true);
  assert.equal(loopbackAllowed('development', undefined), false);
  assert.equal(loopbackAllowed('production', 'true'), false);
});
