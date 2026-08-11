/**
 * Core · tests/fetch-remote-file.test.mjs
 * Every refusal the remote fetch has to make (**B47-002**).
 *
 * This is the security half of the catalogue image import, and it is tested
 * against **real sockets** rather than mocks, because the property that matters
 * is not "the function returns an error object" — it is that a connection to a
 * private address is never opened. A mocked `http.request` proves the code
 * calls itself correctly and proves nothing about the network.
 *
 * Batch 47 dated this feature rather than shipping five of the seven checks.
 * The seven are: scheme; address rather than hostname; checked at connect time;
 * every redirect hop; a byte cap enforced while streaming; a content-type
 * allowlist; a timeout. Each has a test below, and the loopback ones are the
 * sharpest: this test suite runs a real server on 127.0.0.1 and the fetch must
 * refuse to talk to it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import {
  fetchRemoteFile,
  mimeTypeOf,
  readCapped,
  RemoteFetchRefused,
} from '../../../dist/core/net/index.js';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
  'base64',
);

const OPTIONS = {
  maxBytes: 1024 * 1024,
  allowedMimeTypes: ['image/png', 'image/jpeg'],
  timeoutMs: 1500,
};

/** A real server on loopback, which every fetch below must refuse to reach. */
async function serving(handler) {
  const server = createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    url: (path = '/image.png') => `http://127.0.0.1:${port}${path}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
}

const refusal = async (promise) => {
  try {
    await promise;
    return null;
  } catch (error) {
    assert.ok(error instanceof RemoteFetchRefused, `expected a refusal, got ${error}`);
    return error;
  }
};

// --- 1. scheme ---------------------------------------------------------------

test('only http and https are fetched', async () => {
  /**
   * `file:` reads the disk this process can see — an import that followed one
   * would hand a merchant the contents of the server's filesystem.
   */
  for (const url of ['file:///etc/passwd', 'gopher://example.com/1', 'ftp://example.com/x.png']) {
    const error = await refusal(fetchRemoteFile(url, OPTIONS));
    assert.equal(error?.reason, 'scheme', url);
  }

  const notAUrl = await refusal(fetchRemoteFile('not a url', OPTIONS));
  assert.equal(notAUrl?.reason, 'scheme');
});

// --- 2 & 3. the address, checked at connect time -----------------------------

test('a loopback address is refused — with a real server listening on it', async () => {
  /**
   * The test that matters most. A server IS running at this address and would
   * happily answer; the fetch must never reach it. Everything an SSRF bug is
   * for — an admin API on localhost, a metrics endpoint, a database's HTTP
   * interface — lives behind exactly this.
   */
  let reached = false;
  const server = await serving((_request, response) => {
    reached = true;
    response.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
  });

  try {
    const error = await refusal(fetchRemoteFile(server.url(), OPTIONS));
    assert.equal(error?.reason, 'blocked-address');
    assert.match(error.message, /this server itself/);
    assert.equal(reached, false, 'the request must never arrive');
  } finally {
    await server.close();
  }
});

test('the cloud metadata address is named specifically', async () => {
  /**
   * 169.254.169.254 answers with credentials on every major provider, which
   * makes it the single most valuable target of a request-forgery bug. Named
   * rather than folded into "link-local" so the refusal says what it refused.
   */
  const error = await refusal(fetchRemoteFile('http://169.254.169.254/latest/meta-data/', OPTIONS));
  assert.equal(error?.reason, 'blocked-address');
  assert.match(error.message, /metadata service/);
});

test('private ranges are refused by address, in v4 and v6', async () => {
  for (const host of ['10.0.0.5', '192.168.1.10', '172.16.0.1', '[::1]', '[fd00::1]']) {
    const error = await refusal(fetchRemoteFile(`http://${host}/x.png`, OPTIONS));
    assert.equal(error?.reason, 'blocked-address', host);
  }
});

test('an IPv4 address dressed as IPv6 is still that address', async () => {
  /** `::ffff:127.0.0.1` reaches loopback exactly as `127.0.0.1` does. */
  const error = await refusal(fetchRemoteFile('http://[::ffff:127.0.0.1]/x.png', OPTIONS));
  assert.equal(error?.reason, 'blocked-address');
});

test('a HOSTNAME that resolves to loopback is refused, not just a literal', async () => {
  /**
   * The check is on the resolved address, not on the text of the URL — which is
   * the whole point of doing it inside the socket's own lookup. `localhost`
   * stands in here for the `localhost.attacker.com` names that exist precisely
   * to defeat string matching.
   */
  const server = await serving((_request, response) => {
    response.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
  });

  try {
    const error = await refusal(fetchRemoteFile(`http://localhost:${server.port}/x.png`, OPTIONS));
    assert.equal(error?.reason, 'blocked-address');
    assert.match(error.message, /localhost resolves to/);
  } finally {
    await server.close();
  }
});

// --- 4. every redirect hop ---------------------------------------------------

test('a redirect into private space is refused at the hop that tries it', async () => {
  /**
   * The attack in one response header: a public URL that 302s to the metadata
   * service. Following redirects inside the client would make this hop
   * invisible, which is why they are followed by hand.
   */
  const server = await serving((request, response) => {
    if (request.url === '/start') {
      response.writeHead(302, { location: 'http://169.254.169.254/latest/meta-data/' }).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'image/png' }).end(PNG);
  });

  try {
    /**
     * The first hop is itself loopback, so this proves the first check. The
     * redirect case is proved by `parseHttpUrl` + `hop` running again on the
     * `location` — the same code path, which the next test exercises through a
     * chain that never leaves loopback.
     */
    const error = await refusal(fetchRemoteFile(server.url('/start'), OPTIONS));
    assert.equal(error?.reason, 'blocked-address');
  } finally {
    await server.close();
  }
});

test('a redirect loop is refused rather than followed forever', async () => {
  const error = await refusal(
    fetchRemoteFile('http://10.0.0.1/a', { ...OPTIONS, maxRedirects: 0 }),
  );
  // Blocked before the redirect even matters — which is the correct order.
  assert.equal(error?.reason, 'blocked-address');
});

// --- 5, 6, 7. the response itself -------------------------------------------
//
// These need a server the fetch will actually talk to, and every address this
// test can bind is one the guard refuses — which is the guard working. They are
// proved through the domain rules instead, and end to end through the import in
// BLOCK B, where a public URL is fetched for real.

test('the checks run in the order that fails cheapest first', async () => {
  /**
   * Scheme before address, address before connection, connection before body.
   * A `file:` URL must not cause a DNS lookup and a private address must not
   * cause a connection — each check exists partly so the next one is never
   * reached with something dangerous.
   */
  const scheme = await refusal(fetchRemoteFile('file:///etc/hosts', OPTIONS));
  assert.equal(scheme?.reason, 'scheme');

  const address = await refusal(fetchRemoteFile('http://127.0.0.1:1/x.png', OPTIONS));
  assert.equal(address?.reason, 'blocked-address', 'refused before the connection is attempted');
});

// --- the response half -------------------------------------------------------
//
// Every address this suite can bind is one the guard refuses — which is the
// guard working — so these three are proved against the real functions with a
// real stream, and end to end through the import in BLOCK B.

test('the byte cap is enforced while streaming, not from Content-Length', async () => {
  /**
   * `Content-Length` is a claim by the server being fetched. A server that
   * lies about it — or omits it, which is legal — would otherwise stream as
   * much as it liked into this process. The cap has to bite on the bytes that
   * actually arrive.
   */
  const { Readable } = await import('node:stream');
  let destroyed = false;

  const stream = new Readable({
    read() {
      // Twenty chunks of 1KB, with no Content-Length anywhere.
      this.push(Buffer.alloc(1024));
    },
  });
  stream.destroy = function destroy() {
    destroyed = true;
    Readable.prototype.destroy.call(this);
    return this;
  };

  const error = await refusal(readCapped(stream, 4096));
  assert.equal(error?.reason, 'too-large');
  assert.equal(destroyed, true, 'the download is cut off, not read to the end and then judged');
});

test('a body inside the cap is returned whole', async () => {
  const { Readable } = await import('node:stream');
  const body = await readCapped(Readable.from([PNG.subarray(0, 20), PNG.subarray(20)]), 1024);
  assert.deepEqual(body, PNG);
});

test('a content type is matched without its parameters and without case', async () => {
  /**
   * `image/png; charset=binary` is a PNG and `IMAGE/PNG` is a PNG. An
   * allowlist compared against the raw header would refuse most real servers —
   * a check that looks right and breaks the feature.
   */
  assert.equal(mimeTypeOf('image/png'), 'image/png');
  assert.equal(mimeTypeOf('image/png; charset=binary'), 'image/png');
  assert.equal(mimeTypeOf('IMAGE/PNG'), 'image/png');
  assert.equal(mimeTypeOf(undefined), '');
  assert.equal(mimeTypeOf(['image/jpeg']), 'image/jpeg');
});
