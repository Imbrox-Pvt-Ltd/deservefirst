/**
 * apps/api · tests/media-library.e2e.test.mjs
 * A file's whole life over HTTP: uploaded, served, sized, replaced, renamed,
 * found in a page, and deleted.
 *
 * It turns modules off and suspends a store, so it starts an API of its own,
 * with a storage directory of its own beside a file nobody may read.
 * SKIPPED unless `API_TEST_URL` names a stack (**B82-017**).
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises';
import http from 'node:http';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { deflateSync, crc32 } from 'node:zlib';

import { createRequire } from 'node:module';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { people } from './people.mjs';
import { skipNote } from './stack.mjs';

const { createConnection } = createRequire(import.meta.url)('mysql2/promise');

let BASE = null;
let api = null;
let outside = null;
const V = '2026-01';
const STORE_A = 'seed-store-us';
const STORE_B = 'seed-store-in';

const MARKER = 'a file nobody may read through the storefront';

before(async () => {
  if (!OWN_API_WANTED) return void console.log(skipNote('running API', OWN_API_NEEDS));
  outside = await realpath(await mkdtemp(join(tmpdir(), 'df-media-')));
  await mkdir(join(outside, 'data/files'), { recursive: true });
  for (const place of ['marker.txt', 'data/marker.txt']) await writeFile(join(outside, place), MARKER);
  api = await startOwnApi('_media', {
    MAIL_TRANSPORT: 'memory',
    STORAGE_ROOT: join(outside, 'data/files'),
    STORAGE_SPOOL_DIR: join(outside, 'spool'),
    STORAGE_MAX_VIDEO_BYTES: String(40 * 1024 * 1024),
  });
  BASE = api.url;
});
after(async () => {
  await api?.stop();
  if (outside) await rm(outside, { recursive: true, force: true });
});

/** A real, decodable PNG of one colour. */
function png(width, height, rgb = [200, 40, 40]) {
  const chunk = (type, body) => {
    const named = Buffer.concat([Buffer.from(type), body]);
    const out = Buffer.alloc(body.length + 12);
    out.writeUInt32BE(body.length, 0);
    named.copy(out, 4);
    out.writeUInt32BE(crc32(named), body.length + 8);
    return out;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(width).fill(Buffer.from(rgb)))]);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header), chunk('IDAT', deflateSync(Buffer.concat(Array(height).fill(row)))), chunk('IEND', Buffer.alloc(0)),
  ]);
}

async function session(storeId) {
  const login = await fetch(`${BASE}/${V}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' }),
  });
  const first = login.headers.get('set-cookie')?.split(';')[0];
  const scoped = await fetch(`${BASE}/${V}/auth/switch-store`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: first },
    body: JSON.stringify({ storeId }),
  });
  return scoped.headers.get('set-cookie')?.split(';')[0] ?? first;
}

const created = new Set();
let a;
let b;

async function call(cookie, method, path, body) {
  const raw = Buffer.isBuffer(body);
  const response = await fetch(`${BASE}/${V}/files${path}`, {
    method,
    headers: {
      ...(cookie ? { cookie } : {}),
      ...(body === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' }),
    },
    ...(body === undefined ? {} : { body: raw ? body : JSON.stringify(body) }),
  });
  const envelope = await response.json();
  return { status: response.status, data: envelope.data, error: envelope.errors[0] };
}

/** Any other route, as store A's owner. */
async function admin(method, path, body) {
  const response = await fetch(`${BASE}/${V}${path}`, {
    method, headers: { cookie: a, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const { data, errors } = await response.json();
  assert.ok(response.ok, `${method} ${path}: ${JSON.stringify(errors)}`);
  return data;
}

async function upload(name, body, cookie = a) {
  const answer = await call(cookie, 'POST', `/uploads?name=${encodeURIComponent(name)}`, body);
  if (answer.data?.id) created.add(answer.data.id);
  return answer;
}

describe('the media library over HTTP', { skip: !OWN_API_WANTED }, () => {
  if (!BASE) console.log(skipNote('stack', 'API_TEST_URL'));

  before(async () => {
    a = await session(STORE_A);
    b = await session(STORE_B);
  });
  after(async () => {
    if (created.size > 0) await call(a, 'POST', '/bulk-delete', { ids: [...created] });
  });

  test('a file is stored, answers in public, and is gone when deleted', async () => {
    const { status, data } = await upload('Été photo.png', png(40, 20));
    assert.equal(status, 201);
    assert.deepEqual([data.width, data.height, data.mimeType], [40, 20, 'image/png']);

    const served = await fetch(data.url);
    assert.equal(served.status, 200);
    assert.equal(served.headers.get('content-type'), 'image/png');
    assert.equal(served.headers.get('x-content-type-options'), 'nosniff');
    assert.match(served.headers.get('cache-control'), /immutable/);
    assert.deepEqual(Buffer.from(await served.arrayBuffer()), png(40, 20));

    assert.equal((await call(a, 'DELETE', `/files/${data.id}`)).status, 200);
    assert.equal((await fetch(data.url)).status, 404);
    assert.equal((await call(a, 'GET', `/files/${data.id}`)).status, 404);
  });

  test('the contents decide: a page called .png is refused and leaves nothing', async () => {
    const before = (await call(a, 'GET', '/library')).data.total;
    const page = await upload('photo.png', Buffer.from('<html><script>alert(1)</script>'));
    assert.deepEqual([page.status, page.error.reason], [422, 'files.error.type']);
    assert.equal((await upload('photo.heic', Buffer.from('\0\0\0\x18ftypheic\0\0\0\0mif1heic', 'latin1'))).error.reason, 'files.error.heic');
    assert.equal((await upload('empty.txt', Buffer.alloc(0))).status, 422);
    assert.equal((await call(a, 'GET', '/library')).data.total, before);
  });

  test('a body over the limit is refused while it is still arriving', async () => {
    const megabyte = Buffer.alloc(1024 * 1024, 0x61);
    let sent = 0;
    const status = await new Promise((resolve, reject) => {
      const { hostname, port } = new URL(BASE);
      // No content-length: the server has only the bytes to go by.
      const request = http.request(
        { hostname, port, method: 'POST', path: `/${V}/files/uploads?name=big.txt`,
          headers: { cookie: a, 'content-type': 'application/octet-stream', 'transfer-encoding': 'chunked' } },
        (response) => { response.resume(); request.destroy(); resolve(response.statusCode); },
      );
      request.on('error', reject);
      const pump = () => {
        if (request.destroyed || sent >= 60) return;
        sent += 1;
        request.write(megabyte, () => setImmediate(pump));
      };
      pump();
    });
    assert.equal(status, 422);
    assert.ok(sent < 60, `stopped after ${sent} MB`);
  });

  test('a refusal half way through does not hang whoever uses the connection next', async () => {
    // The admin sends everything over a few kept connections. One left holding
    // the rest of a refused upload answers nothing that is sent on it again.
    const megabyte = new Uint8Array(1024 * 1024);
    let left = 24;
    const body = new ReadableStream({ pull: (to) => (left-- > 0 ? to.enqueue(megabyte) : to.close()) });
    const refused = await fetch(`${BASE}/${V}/files/uploads?name=big.bin`, {
      method: 'POST', duplex: 'half', body,
      headers: { cookie: a, 'content-type': 'application/octet-stream' },
    });
    await refused.text();
    assert.equal(refused.status, 422);
    for (let index = 0; index < 3; index += 1) {
      const next = await fetch(`${BASE}/${V}/files/limits`, { headers: { cookie: a }, signal: AbortSignal.timeout(3000) });
      assert.equal(next.status, 200);
      await next.text();
    }
  });

  test('a file sent as the wrong kind of body is told so', async () => {
    const send = (type, body) =>
      fetch(`${BASE}/${V}/files/uploads?name=photo.png`, {
        method: 'POST', headers: { cookie: a, ...(type ? { 'content-type': type } : {}) }, body,
      });
    const form = new FormData();
    form.append('file', new Blob([png(4, 4)]), 'photo.png');
    for (const [type, body] of [
      ['image/png', png(4, 4)], [null, form], ['text/csv', 'a,b'], ['application/json', '{}'],
      ['application/json', '{"name":"photo.png"}'], ['image/png', Buffer.alloc(5 * 1024 * 1024)],
    ]) {
      const refused = await send(type, body);
      const { errors } = await refused.json();
      assert.equal(refused.status, 415, `${type}: ${JSON.stringify(errors)}`);
      assert.equal(errors[0].code, 'validation_failed');
    }
    // Not only here: every address reads a body the same way.
    const elsewhere = await fetch(`${BASE}/${V}/auth/login`, {
      method: 'POST', headers: { 'content-type': 'image/png' }, body: png(4, 4),
    });
    assert.equal(elsewhere.status, 415);
    assert.equal((await call(a, 'GET', '/limits')).status, 200, 'the connection is still usable');
  });

  test('an SVG is served without its script, under a policy that forbids one', async () => {
    const { data } = await upload('logo.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 9 9" onload="x()"><script>x()</script><path d="M0 0"/></svg>'));
    const served = await fetch(data.url);
    assert.match(served.headers.get('content-security-policy'), /default-src 'none'.*sandbox/);
    const text = await served.text();
    assert.match(text, /<path d="M0 0"\/>/);
    assert.doesNotMatch(text, /script|onload/);
  });

  test('no path reaches outside the store it names, however it is written', async () => {
    /** The request line as given: a client library would tidy the path first. */
    const line = (path) =>
      new Promise((resolve, reject) => {
        const { hostname, port } = new URL(BASE);
        const socket = connect(Number(port), hostname, () =>
          socket.write(`GET ${path} HTTP/1.1\r\nHost: ${hostname}\r\nConnection: close\r\n\r\n`));
        const chunks = [];
        socket.on('data', (chunk) => chunks.push(chunk)).on('error', reject);
        socket.on('end', () => {
          const text = Buffer.concat(chunks).toString('latin1');
          resolve({ status: Number(text.split(' ')[1]), text });
        });
      });

    // The markers sit one and two levels above the storage root.
    const climbs = ['..', '../..', '../../..', '../../../..'];
    const spellings = [
      (path) => path,
      (path) => path.replaceAll('/', '%2f'),
      (path) => path.replaceAll('.', '%2e'),
      (path) => path.replaceAll('.', '%2e').replaceAll('/', '%2F'),
      (path) => path.replaceAll('.', '%252e').replaceAll('/', '%252f'),
      (path) => path.replaceAll('/', '\\'),
      (path) => path.replaceAll('/', '%5c'),
      (path) => path.replaceAll('..', '....//'),
    ];
    const absolute = [join(outside, 'marker.txt'), join(outside, 'data')];
    const paths = [
      ...climbs.flatMap((climb) => spellings.flatMap((spell) => [
        `/files/${spell(climb)}/marker.txt`,
        `/files/${STORE_A}/${spell(climb)}/marker.txt`,
        `/files/${STORE_A}/files/${spell(climb)}/marker.txt`,
        `/files/${STORE_A}%2f${spell(climb)}/marker.txt`,
      ])),
      ...absolute.flatMap((path) => [
        `/files/${encodeURIComponent(path)}/marker.txt`,
        `/files/${STORE_A}/${path}`,
        `/files/${STORE_A}/${encodeURIComponent(path)}`,
        `/files/${encodeURIComponent(path)}`,
      ]),
      `/files/${STORE_A}/marker.txt%00.png`,
    ];
    for (const path of paths) {
      const { status, text } = await line(path);
      assert.ok([400, 404].includes(status), `${status} ${path}`);
      assert.ok(!text.includes(MARKER), path);
    }

    const { data } = await upload('beside.txt', Buffer.from('beside the link'));
    const own = new URL(data.url).pathname;
    assert.match((await line(own)).text, /beside the link/, 'an ordinary address still answers');
    const folder = join(outside, 'data', own.slice(0, own.lastIndexOf('/')));
    await symlink(join(outside, 'marker.txt'), join(folder, 'link.txt'));
    await symlink(outside, join(folder, 'folder'));
    for (const path of ['link.txt', 'folder/marker.txt']) {
      const { status, text } = await line(`${own.slice(0, own.lastIndexOf('/'))}/${path}`);
      assert.equal(status, 404, path);
      assert.ok(!text.includes(MARKER), path);
    }
  });

  test('replacing keeps the address, versions it, and refuses another type', async () => {
    const { data } = await upload('swap.png', png(10, 10));
    const swapped = await call(a, 'PUT', `/files/${data.id}/content?version=${data.version}`, png(30, 15, [0, 0, 255]));
    assert.equal(swapped.status, 200);
    assert.equal(swapped.data.url.split('?')[0], data.url.split('?')[0]);
    assert.notEqual(swapped.data.url, data.url);
    // The address a post already holds answers with the new picture.
    const old = await fetch(data.url);
    assert.deepEqual(Buffer.from(await old.arrayBuffer()), png(30, 15, [0, 0, 255]));
    assert.doesNotMatch(old.headers.get('cache-control'), /immutable/);

    const other = await call(a, 'PUT', `/files/${data.id}/content`, Buffer.from('plain'));
    assert.notEqual(other.status, 200);
    const stale = await call(a, 'PUT', `/files/${data.id}/content?version=${data.version}`, png(9, 9));
    assert.equal(stale.status, 409);
  });

  test('a rename keeps the address, and a stale save is a conflict', async () => {
    const { data } = await upload('before.png', png(8, 8));
    const renamed = await call(a, 'PATCH', `/files/${data.id}`, { name: 'After', alt: 'A square', version: data.version });
    assert.deepEqual([renamed.data.name, renamed.data.alt], ['After.png', 'A square']);
    assert.equal(renamed.data.url, data.url);
    assert.equal((await fetch(data.url)).status, 200);
    // An address written while a rename still moved it: same id, another name.
    const other = data.url.replace('-before.png', '-older-name.png');
    assert.notEqual(other, data.url);
    assert.deepEqual(Buffer.from(await (await fetch(other)).arrayBuffer()), png(8, 8));
    assert.equal((await fetch(other.replace(STORE_A, STORE_B))).status, 404);
    const stale = await call(a, 'PATCH', `/files/${data.id}`, { alt: 'lost', version: data.version });
    assert.deepEqual([stale.status, stale.error.reason], [409, 'files.error.conflict']);
    assert.equal((await call(a, 'GET', `/files/${data.id}`)).data.alt, 'A square');
  });

  test('a post keeps its picture through a rename and being chosen again, and the file stays in use', async () => {
    const { data } = await upload('cover.png', png(12, 6));
    const blog = await admin('POST', '/content/blogs', { title: `Rename probe ${Date.now()}` });
    const post = await admin('POST', '/content/blog_posts', {
      blogId: blog.id, title: `Rename probe ${Date.now()}`, image: { fileId: data.id, alt: '' },
    });
    const usedIn = async () =>
      (await call(a, 'POST', '/usage', { ids: [data.id] })).data[0].usedIn.map((entry) => [entry.kind, entry.id]);
    try {
      await call(a, 'PATCH', `/files/${data.id}`, { name: 'cover-renamed' });
      await call(a, 'PUT', `/files/${data.id}/content`, png(20, 10));
      const { url: current } = (await call(a, 'GET', `/files/${data.id}`)).data;
      const saved = await admin('PATCH', `/content/blog_posts/${post.id}`, { version: post.version, image: { fileId: data.id, alt: 'x' } });
      assert.equal(saved.image.url, current, 'choosing it again takes the address it has now');
      assert.equal((await fetch(saved.image.url)).status, 200);
      assert.deepEqual(await usedIn(), [['post', post.id]]);
      assert.ok(!(await call(a, 'GET', '/library?usedIn=none&query=cover-renamed')).data.items.length);
    } finally {
      await admin('DELETE', `/content/blog_posts/${post.id}`);
      await admin('DELETE', `/content/blogs/${blog.id}`);
    }
    assert.deepEqual(await usedIn(), []);
  });

  test('a file replaced or renamed shows on the next public request, cached page or not', async () => {
    const { data } = await upload('public.png', png(12, 6));
    const page = await admin('POST', '/content/pages', {
      title: `Public probe ${Date.now()}`, body: `<p><img src="${data.url}" alt=""></p>`,
    });
    await admin('POST', `/content/pages/${page.id}/status`, { status: 'published', version: page.version });
    const connection = await createConnection(api.database);
    const visit = () =>
      new Promise((resolve, reject) => {
        const { hostname, port } = new URL(BASE);
        http.get({ hostname, port, path: `/pages/${page.handle}`, headers: { host: `acme-us.localhost:${port}` } }, (response) => {
          let html = '';
          response.on('data', (part) => { html += part; });
          response.on('end', () => {
            const address = new RegExp(`[^"]*${data.id}[^"]*`).exec(html)?.[0];
            resolve({ status: response.statusCode, cache: response.headers['x-cache'], address });
          });
        }).on('error', reject);
      });
    try {
      assert.equal((await visit()).address, data.url);
      const kept = await visit();
      assert.deepEqual([kept.status, kept.cache, kept.address], [200, 'hit', data.url]);
      const { data: swapped } = await call(a, 'PUT', `/files/${data.id}/content`, png(24, 12));
      const { address } = await visit();
      assert.equal(address, swapped.url, 'the page names the new bytes, so no browser keeps the old ones');
      assert.deepEqual(Buffer.from(await (await fetch(address)).arrayBuffer()), png(24, 12));
      await call(a, 'PATCH', `/files/${data.id}`, { name: 'public-renamed' });
      assert.equal((await fetch((await visit()).address)).status, 200);
    } finally {
      await connection.query('DELETE FROM pages WHERE id = ?', [page.id]);
      await connection.end();
    }
  });

  test('a file named only by its id counts: a metaobject entry, a custom field, the sharing image', async () => {
    const { data } = await upload('by-id.png', png(4, 4));
    const spare = (await upload('by-id-spare.png', png(4, 4))).data;
    const definition = await admin('POST', '/content/metaobject-definitions', {
      type: `usage_probe_${Date.now()}`, name: 'Usage probe',
      fields: [{ key: 'picture', name: 'Picture', type: 'file_reference', required: false }],
    });
    const entry = await admin('POST', '/content/metaobjects', { definitionId: definition.id, handle: `usage-${Date.now()}`, values: { picture: data.id } });
    const page = await admin('POST', '/content/pages', { title: 'Custom field probe', body: '' });
    const preferences = await admin('GET', '/storefront/preferences');
    const sharing = async (fileId) => admin('PUT', '/storefront/preferences', {
      socialImageFileId: fileId, expectedVersion: (await admin('GET', '/storefront/preferences')).version,
    });
    await sharing(data.id);
    const connection = await createConnection(api.database);
    try {
      await connection.query(
        "INSERT INTO pages_metafields (id, store_id, owner_id, namespace, metafield_key, value_type, value) VALUES (?, ?, ?, 'custom', 'p', 'file_reference', ?)",
        [`probe-${page.id}`.slice(0, 64), STORE_A, page.id, data.id],
      );
      const [used, unused] = await Promise.all([data, spare].map(async ({ id }) => (await call(a, 'POST', '/usage', { ids: [id] })).data[0].usedIn));
      assert.deepEqual(
        used.map(({ kind, id, parentId }) => [kind, id, parentId]).sort(),
        [['metaobject', entry.id, definition.id], ['page', page.id, null], ['preferences', STORE_A, null]],
      );
      assert.deepEqual(unused, []);
      const names = async (query) => (await call(a, 'GET', `/library?query=by-id&${query}`)).data.items.map((file) => file.id);
      assert.deepEqual(await names('usedIn=any'), [data.id]);
      assert.deepEqual(await names('usedIn=metaobject'), [data.id]);
      assert.deepEqual(await names('usedIn=none'), [spare.id]);
    } finally {
      await connection.query('DELETE FROM pages_metafields WHERE owner_id = ?', [page.id]);
      await connection.query('DELETE FROM pages WHERE id = ?', [page.id]);
      await connection.query('DELETE FROM metaobject_entries WHERE id = ?', [entry.id]);
      await connection.end();
      await sharing(preferences.socialImageFileId ?? null);
    }
    assert.deepEqual((await call(a, 'POST', '/usage', { ids: [data.id] })).data[0].usedIn, []);
  });

  test('a video over the ordinary limit is stored, played in parts, and stopped at its own limit', async () => {
    const { maxBytes, maxVideoBytes } = (await call(a, 'GET', '/limits')).data;
    assert.deepEqual([maxBytes, maxVideoBytes], [20 * 1024 * 1024, 40 * 1024 * 1024]);
    const video = (megabytes) => {
      const body = Buffer.alloc(megabytes * 1024 * 1024, 5);
      body.write('\0\0\0\x18ftypisom', 'latin1');
      return body;
    };
    const { status, data } = await upload('clip.mp4', video(30));
    assert.deepEqual([status, data.mimeType, data.sizeBytes], [201, 'video/mp4', 30 * 1024 * 1024]);
    const part = await fetch(data.url, { headers: { range: 'bytes=4-7' } });
    assert.deepEqual([part.status, await part.text(), part.headers.get('content-range')], [206, 'ftyp', `bytes 4-7/${data.sizeBytes}`]);
    // Nobody can read this one, so it stays as it is.
    assert.ok(Buffer.from(await (await fetch(data.url)).arrayBuffer()).equals(video(30)));
    const readable = video(30);
    readable.writeUInt32BE(readable.length - 24, 24);
    readable.write('mdat', 28, 'latin1');
    const film = (await upload('film.mp4', readable)).data;
    assert.ok(Buffer.from(await (await fetch(film.url)).arrayBuffer()).equals(readable));
    const swapped = await call(a, 'PUT', `/files/${data.id}/content`, video(25));
    assert.deepEqual([swapped.status, swapped.data.sizeBytes], [200, 25 * 1024 * 1024]);
    const over = await upload('long.mp4', video(41));
    assert.equal(over.status === 413 || over.error.reason === 'files.error.tooLarge', true, JSON.stringify(over));
  });

  test('the library narrows, orders and counts', async () => {
    const mark = `m${Date.now()}`;
    const small = (await upload(`${mark}-b.png`, png(4, 4))).data;
    const large = (await upload(`${mark}-a.txt`, Buffer.alloc(5000, 0x61))).data;
    await call(a, 'PATCH', `/files/${small.id}`, { alt: 'described' });
    const ids = async (query) =>
      (await call(a, 'GET', `/library?query=${mark}&${query}`)).data.items.map((file) => file.id);
    assert.deepEqual(await ids('sort=name'), [large.id, small.id]);
    assert.deepEqual(await ids('sort=name-desc'), [small.id, large.id]);
    assert.deepEqual(await ids('sort=smallest'), [small.id, large.id]);
    assert.deepEqual(await ids('sort=largest'), [large.id, small.id]);
    assert.deepEqual(await ids('kind=image'), [small.id]);
    assert.deepEqual(await ids('kind=document'), [large.id]);
    assert.deepEqual(await ids('minBytes=4000'), [large.id]);
    assert.deepEqual(await ids('maxBytes=4000'), [small.id]);
    assert.deepEqual(await ids('alt=missing'), [large.id]);
    assert.deepEqual(await ids('usedIn=any'), []);
    assert.equal((await ids('usedIn=none')).length, 2);
    const page = (await call(a, 'GET', `/library?query=${mark}&pageSize=1&page=9&sort=name`)).data;
    assert.deepEqual([page.total, page.page, page.items[0].id], [2, 2, small.id]);
  });

  test('a file on a page says so, until the page lets go of it', async () => {
    const { data } = await upload('used.png', png(4, 4));
    const page = async (method, path, body) => {
      const response = await fetch(`${BASE}/${V}/content/pages${path}`, {
        method, headers: { cookie: a, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return (await response.json()).data;
    };
    const made = await page('POST', '', { title: 'Media usage probe', body: `<p><img src="${data.url}" alt=""></p>` });
    try {
      const [usage] = (await call(a, 'POST', '/usage', { ids: [data.id] })).data;
      assert.deepEqual(usage.usedIn.map((entry) => [entry.kind, entry.id, entry.title]), [['page', made.id, 'Media usage probe']]);
      const listed = (await call(a, 'GET', '/library?usedIn=page')).data.items;
      assert.ok(listed.some((file) => file.id === data.id));
      assert.ok(!(await call(a, 'GET', '/library?usedIn=post')).data.items.some((file) => file.id === data.id));
    } finally {
      // Pages have no delete of their own here, so the probe page stays, empty.
      await page('PATCH', `/${made.id}`, { title: 'Media usage probe', body: '', version: made.version });
    }
    assert.deepEqual((await call(a, 'POST', '/usage', { ids: [data.id] })).data[0].usedIn, []);
  });

  test('who may not read posts learns that a file is in use, not what the draft is called', async () => {
    const title = `An unannounced plan ${Date.now()}`;
    const { data } = await upload('plan.png', png(4, 4));
    const blog = await admin('POST', '/content/blogs', { title: `Plans ${Date.now()}` });
    const post = await admin('POST', '/content/blog_posts', { blogId: blog.id, title, image: { fileId: data.id, alt: '' }, status: 'draft' });
    const crowd = people(BASE);
    const owner = await crowd.signIn('dev@acme.test');
    await owner('POST', '/auth/switch-store', { storeId: STORE_A });
    const hire = async (name, permissions) => {
      const role = await owner('POST', '/auth/organization/roles', { name: `${name} ${Date.now()}`, permissions });
      assert.equal(role.status, 201, JSON.stringify(role));
      return crowd.hire(owner, name, role.data.id, [STORE_A]);
    };
    try {
      const filer = await hire('filer', ['store.read', 'files.read']);
      const reader = await hire('reader', ['store.read', 'files.read', 'content.read']);
      for (const ask of [
        async (who) => (await who('POST', '/files/usage', { ids: [data.id] })).data[0].usedIn,
        async (who) => (await who('GET', `/files/files/${data.id}`)).data.usedIn,
      ]) {
        assert.deepEqual((await ask(filer)).map((use) => [use.kind, use.title]), [['post', null]]);
        assert.deepEqual((await ask(reader)).map((use) => [use.kind, use.title]), [['post', title]]);
      }
    } finally {
      await admin('DELETE', `/content/blog_posts/${post.id}`);
      await admin('DELETE', `/content/blogs/${blog.id}`);
    }
  });

  test('another store sees none of it and can change none of it', async () => {
    const { data } = await upload('private.png', png(6, 6));
    assert.equal((await call(b, 'GET', `/files/${data.id}`)).status, 404);
    assert.equal((await call(b, 'PATCH', `/files/${data.id}`, { alt: 'x' })).status, 404);
    assert.equal((await call(b, 'PUT', `/files/${data.id}/content`, png(1, 1))).status, 404);
    assert.equal((await call(b, 'DELETE', `/files/${data.id}`)).status, 404);
    assert.deepEqual((await call(b, 'POST', '/usage', { ids: [data.id] })).data, []);
    assert.deepEqual((await call(b, 'POST', '/bulk-delete', { ids: [data.id] })).data, { deleted: [], failed: [data.id] });
    assert.ok(!(await call(b, 'GET', '/library')).data.items.some((file) => file.id === data.id));
    assert.equal((await fetch(data.url.replace(STORE_A, STORE_B))).status, 404);
    assert.equal((await fetch(data.url)).status, 200);
  });

  test('nobody signed out can read the library or add to it', async () => {
    assert.notEqual((await call(null, 'GET', '/library')).status, 200);
    assert.notEqual((await call(null, 'POST', '/uploads?name=a.png', png(1, 1))).status, 201);
  });

  test('a sized address is a smaller image, where this install can make one', async (t) => {
    if (!(await call(a, 'GET', '/limits')).data.resizesImages) return t.skip('no image engine here');
    const { data } = await upload('wide.png', png(400, 200));
    const webp = await fetch(`${data.url}&width=100`, { headers: { accept: 'image/webp' } });
    assert.equal(webp.headers.get('content-type'), 'image/webp');
    assert.match(webp.headers.get('vary') ?? '', /accept/i);
    assert.match(webp.headers.get('cache-control'), /immutable/);
    const plain = Buffer.from(await (await fetch(`${data.url}&width=100`, { headers: { accept: 'image/png' } })).arrayBuffer());
    assert.deepEqual([plain.readUInt32BE(16), plain.readUInt32BE(20)], [100, 50]);
    const crop = Buffer.from(await (await fetch(`${data.url}&width=50&height=50&crop=center&format=png`)).arrayBuffer());
    assert.deepEqual([crop.readUInt32BE(16), crop.readUInt32BE(20)], [50, 50]);
  });
});

/** Asks until the address answers with `status`, or the wait is clearly over. */
async function settles(url, status) {
  let response;
  for (const end = Date.now() + 15_000; Date.now() < end; ) {
    response = await fetch(url);
    if (response.status === status) return response;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  assert.fail(`${url} answers ${response.status}, not ${status}`);
}

/**
 * In this file, after the cases above, because files run side by side and these
 * switch modules off. Content needs Files, so an operator cannot turn Files off
 * alone: the address closes when both are off, or when the store is suspended.
 * A store's own switch reaches its files within ten seconds, so this waits.
 */
describe('a store whose files should not answer', { skip: !OWN_API_WANTED }, () => {
  let mine;
  let other;
  const send = async (cookie, method, path, sent) => {
    const response = await fetch(`${BASE}/${V}${path}`, {
      method, headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify(sent),
    });
    return { status: response.status, text: await response.text() };
  };
  const toggle = (moduleId, enabled) => send(b, 'PUT', `/platform/store-modules/${moduleId}`, { enabled });

  before(async () => {
    a = await session(STORE_A);
    b = await session(STORE_B);
    mine = (await call(b, 'POST', '/uploads?name=gate.txt', Buffer.from('gate'))).data;
    other = (await call(a, 'POST', '/uploads?name=gate.txt', Buffer.from('gate'))).data;
  });
  after(async () => {
    await call(b, 'DELETE', `/files/${mine.id}`);
    await call(a, 'DELETE', `/files/${other.id}`);
  });

  test('Content and Files both off: 404, not stored, and back when they return', async () => {
    assert.match((await settles(mine.url, 200)).headers.get('cache-control'), /immutable/);
    try {
      for (const moduleId of ['storefront', 'content', 'files']) {
        const off = await toggle(moduleId, false);
        assert.equal(off.status, 200, off.text);
      }
      const closed = await settles(mine.url, 404);
      assert.equal(closed.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(other.url)).status, 200);
    } finally {
      for (const moduleId of ['files', 'content', 'storefront']) assert.equal((await toggle(moduleId, true)).status, 200);
    }
    await settles(mine.url, 200);
  });

  test('a suspended store: 503, not stored, and back when it is restored', async (t) => {
    const login = await fetch(`${BASE}/${V}/auth/login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: 'operator@deservefirst.test', password: 'a-perfectly-fine-passphrase' }),
    });
    const operator = login.headers.get('set-cookie')?.split(';')[0] ?? '';
    const suspend = (on) =>
      send(operator, 'POST', `/platform/stores/${STORE_B}/suspension`, { suspend: on, reason: 'File gate test' });
    const first = await suspend(true);
    if (first.status === 404) return t.skip('this build has no store suspension');
    assert.equal(first.status, 200, first.text);
    try {
      const closed = await settles(mine.url, 503);
      assert.equal(closed.headers.get('cache-control'), 'no-store');
      assert.equal((await fetch(other.url)).status, 200);
    } finally {
      assert.equal((await suspend(false)).status, 200);
    }
    await settles(mine.url, 200);
  });
});
