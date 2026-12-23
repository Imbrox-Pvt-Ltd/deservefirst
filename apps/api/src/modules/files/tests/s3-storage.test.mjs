/**
 * Files · tests/s3-storage.test.mjs
 * The object-store provider, against a small server that checks signatures.
 *
 * The first two cases replay the signing protocol's own published examples, so
 * the arithmetic is held to somebody else's answer. The rest talk to a local
 * server that recomputes each signature from what arrived. None of this has
 * met a real bucket.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test, { after, before } from 'node:test';

import { S3StorageProvider } from '../../../../dist/modules/files/infrastructure/s3-storage.provider.js';
import { presignedUrl, sha256Hex, signedHeadersFor } from '../../../../dist/modules/files/infrastructure/sigv4.js';

/** The protocol documentation's example credentials; they open nothing. */
const EXAMPLE = {
  accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
  secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
};
const AT = new Date('2013-05-24T00:00:00Z');

test('a signed GET matches the published example', () => {
  const headers = signedHeadersFor({
    method: 'GET',
    url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'),
    headers: { Range: 'bytes=0-9' },
    payloadHash: sha256Hex(''),
    region: 'us-east-1',
    keys: EXAMPLE,
    at: AT,
  });
  assert.match(headers.authorization, /Signature=f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41$/);
});

test('a presigned link matches the published example', () => {
  const link = presignedUrl(
    { method: 'GET', url: new URL('https://examplebucket.s3.amazonaws.com/test.txt'), region: 'us-east-1', keys: EXAMPLE, at: AT },
    86400,
  );
  assert.match(link, /X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404$/);
});

const objects = new Map();
const requests = [];
let server;
let config;
let failWith = null;

before(async () => {
  server = createServer(async (request, response) => {
    const chunks = [];
    for await (const chunk of request) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const url = new URL(request.url, `http://${request.headers.host}`);
    requests.push({ method: request.method, path: url.pathname, headers: request.headers });

    const names = /SignedHeaders=([^,]+)/.exec(request.headers.authorization ?? '')?.[1].split(';') ?? [];
    const own = Object.fromEntries(
      names.filter((name) => name !== 'host' && !name.startsWith('x-amz-')).map((name) => [name, request.headers[name]]),
    );
    const stamp = String(request.headers['x-amz-date']).replace(/^(....)(..)(..T..)(..)(..Z)$/, '$1-$2-$3:$4:$5');
    const expected = signedHeadersFor({
      method: request.method, url, headers: own, payloadHash: sha256Hex(body), region: 'test-1', keys: EXAMPLE, at: new Date(stamp),
    }).authorization;

    if (failWith) return response.writeHead(failWith).end('<Error>secret-bucket-detail</Error>');
    if (request.headers.authorization !== expected) return response.writeHead(403).end();
    if (request.method === 'HEAD') return response.writeHead(objects.has(url.pathname) ? 200 : 404, { 'content-length': objects.get(url.pathname)?.length ?? 0 }).end();
    if (request.method === 'PUT') { objects.set(url.pathname, body); return response.writeHead(200).end(); }
    if (request.method === 'DELETE') { objects.delete(url.pathname); return response.writeHead(204).end(); }
    const found = objects.get(url.pathname);
    const [, from, to] = /bytes=(\d+)-(\d+)/.exec(request.headers.range ?? '') ?? [];
    if (found && from) return response.writeHead(206).end(found.subarray(Number(from), Number(to) + 1));
    return found ? response.writeHead(200).end(found) : response.writeHead(404).end();
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  config = {
    provider: 's3', root: '/unused', bucket: 'media', region: 'test-1', prefix: 'install-a',
    endpoint: `http://127.0.0.1:${server.address().port}`, publicBaseUrl: 'https://files.example', ...EXAMPLE,
  };
});
after(() => server.close());

test('an object goes in, comes back, is replaced and is removed', async () => {
  const s3 = new S3StorageProvider(config);
  const stored = await s3.put('store-a', 'files/x.png', Buffer.from('one'), 'image/png');
  assert.equal(stored.url, 'https://files.example/files/store-a/files/x.png');
  assert.equal(requests.at(-1).path, '/media/install-a/store-a/files/x.png');
  assert.equal(requests.at(-1).headers['content-type'], 'image/png');
  assert.equal(String(await s3.get('store-a', 'files/x.png')), 'one');
  await s3.put('store-a', 'files/x.png', Buffer.from('two'), 'image/png');
  assert.equal(String(await s3.get('store-a', 'files/x.png')), 'two');
  assert.equal(await s3.get('store-b', 'files/x.png'), null);
  await s3.delete('store-a', 'files/x.png');
  assert.equal(await s3.get('store-a', 'files/x.png'), null);
});

test('a file on disk goes up with its length and signature, and comes back in part', async () => {
  const s3 = new S3StorageProvider(config);
  const path = join(tmpdir(), `df-s3-${process.pid}`);
  const body = Buffer.alloc(300_000, 'abc');
  await writeFile(path, body);
  try {
    const file = { path, size: body.length, sha256: sha256Hex(body) };
    await s3.putFile('store-a', 'files/v.mp4', file, 'video/mp4');
    assert.equal(requests.at(-1).headers['content-length'], '300000');
    assert.equal(await s3.sizeOf('store-a', 'files/v.mp4'), 300_000);
    assert.equal(await s3.sizeOf('store-a', 'files/none.mp4'), null);
    const part = await s3.read('store-a', 'files/v.mp4', { start: 1, end: 3 });
    assert.equal(String(Buffer.concat(await part.toArray())), 'bca');
    assert.equal(await s3.read('store-a', 'files/none.mp4', { start: 0, end: 1 }), null);
    await assert.rejects(s3.putFile('store-a', 'files/v.mp4', { ...file, sha256: sha256Hex('other') }, 'video/mp4'), /403/);
  } finally {
    await rm(path, { force: true });
  }
});

test('the wrong secret is refused by the server, so the signature is really checked', async () => {
  const s3 = new S3StorageProvider({ ...config, secretAccessKey: 'wrong' });
  await assert.rejects(s3.put('store-a', 'files/x.png', Buffer.from('x'), 'image/png'), /refused to save.*403/);
});

test('no address leaves the store, and nothing is sent for one that tries', async () => {
  const s3 = new S3StorageProvider(config);
  const sent = requests.length;
  for (const [store, key] of [['..', 'x'], ['store-a', '../store-b/x'], ['a/b', 'x'], ['store-a', 'x?acl']]) {
    await assert.rejects(s3.get(store, key), /not allowed/);
  }
  assert.equal(requests.length, sent);
});

test("a failure says so without repeating the store's own words", async () => {
  failWith = 500;
  try {
    await assert.rejects(new S3StorageProvider(config).get('store-a', 'files/x'), (error) => {
      assert.equal(error.status, 502);
      assert.doesNotMatch(error.message, /secret|media|AKIA/);
      return true;
    });
  } finally {
    failWith = null;
  }
});

test('missing configuration fails at boot and names what is missing, never a value', () => {
  assert.throws(() => new S3StorageProvider({ ...config, bucket: null, secretAccessKey: null }), (error) => {
    assert.match(error.message, /STORAGE_BUCKET, STORAGE_SECRET_ACCESS_KEY is not set/);
    assert.doesNotMatch(error.message, /AKIA/);
    return true;
  });
});

test('a session token travels, and is part of what is signed', async () => {
  const s3 = new S3StorageProvider({ ...config, sessionToken: 'temporary' });
  await s3.get('store-a', 'files/none').catch(() => null);
  assert.equal(requests.at(-1).headers['x-amz-security-token'], 'temporary');
  assert.match(requests.at(-1).headers.authorization, /x-amz-security-token/);
});
