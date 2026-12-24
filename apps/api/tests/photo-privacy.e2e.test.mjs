/**
 * apps/api · tests/photo-privacy.e2e.test.mjs
 * A phone's photo, asked for every way a visitor can: right way up, small enough
 * for the screen, and silent about where it was taken. Uploaded before that was
 * so, too.
 * SKIPPED unless `API_TEST_URL` and `DATABASE_URL` name a stack.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { chmod, mkdtemp, readFile, readdir, realpath, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, PREPARING_MS, startOwnApi } from './own-api.mjs';

const require = createRequire(import.meta.url);
// The engine the API resizes with, found where it finds it.
const web = createRequire(new URL('../../web/package.json', import.meta.url));
const sharp = createRequire(web.resolve('next/package.json'))('sharp');
const STORE = 'seed-store-us';
const TELLS = /QAPhone|SN-4711|Zoe Example/;

test('nobody who asks for a photo learns where, with what or by whom it was taken', { skip: !OWN_API_WANTED && `needs ${OWN_API_NEEDS}`, timeout: PREPARING_MS + 300_000 }, async (t) => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'df-photo-')));
  const api = await startOwnApi('photo', { STORAGE_ROOT: join(root, 'files'), STORAGE_SPOOL_DIR: join(root, 'spool') });
  t.after(async () => { await api.stop(); await rm(root, { recursive: true, force: true }); });
  const db = await require('mysql2/promise').createConnection(api.database);
  t.after(() => db.end());

  const V = `${api.url}/2026-01`;
  const json = { 'content-type': 'application/json' };
  let cookie = '';
  const ask = async (method, path, body) => {
    const raw = Buffer.isBuffer(body);
    const response = await fetch(`${V}${path}`, {
      method,
      headers: { cookie, ...(raw ? { 'content-type': 'application/octet-stream' } : json) },
      body: raw ? body : body && JSON.stringify(body),
    });
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    const answer = await response.json();
    assert.ok(response.status < 300, `${method} ${path}: ${JSON.stringify(answer.errors)}`);
    return answer.data;
  };
  await ask('POST', '/auth/login', { email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' });
  await ask('POST', '/auth/switch-store', { storeId: STORE });

  // Lying on its side, as a phone writes it: 1200 wide and 900 high, to be turned.
  const photo = await sharp(randomBytes(1200 * 900 * 3), { raw: { width: 1200, height: 900, channels: 3 } })
    .withMetadata({
      orientation: 6, icc: 'p3',
      exif: { IFD0: { Make: 'QAPhone', Artist: 'Zoe Example' }, IFD2: { BodySerialNumber: 'SN-4711' }, IFD3: { GPSLatitudeRef: 'N', GPSLatitude: '48/1 51/1 30/1' } },
    }).jpeg().toBuffer();
  assert.match(photo.toString('latin1'), TELLS);
  const exact = async (body) => sharp(body).raw().toBuffer();

  const read = async (address) => {
    const response = await fetch(new URL(address, api.url));
    const body = Buffer.from(await response.arrayBuffer());
    return { status: response.status, body, length: response.headers.get('content-length') };
  };
  const silent = async (address, what) => {
    const { status, body } = await read(address);
    assert.equal(status, 200, `${what} ${address}`);
    assert.doesNotMatch(body.toString('latin1'), TELLS, what);
    assert.ok(!body.includes(Buffer.from('N\0\0\0')), what);
    return body;
  };

  const file = await ask('POST', '/files/uploads?name=walk.jpg&alt=Walk', photo);
  const served = await silent(file.url, 'the original address');
  const seen = await sharp(served).metadata();
  assert.equal(seen.orientation, 6);
  assert.ok(seen.icc?.length > 0, 'the colour profile stays');
  assert.deepEqual(await exact(served), await exact(photo), 'not a pixel is different');
  const width = (address, w) => `${address}${address.includes('?') ? '&' : '?'}width=${w}`;
  await silent(width(file.url, 400), 'a smaller copy');

  // As it was stored before: the same row, with the photo as it came from the phone.
  const [[row]] = await db.query('SELECT * FROM files WHERE id = ?', [file.id]);
  const at = join(root, 'files', STORE, row.storage_key);
  assert.doesNotMatch((await readFile(at)).toString('latin1'), TELLS, 'and nothing is kept of it on disk');
  await writeFile(at, photo);
  await db.query('UPDATE files SET cleaned = NULL, content_version = ?, size_bytes = ? WHERE id = ?', ['0123456789abcdef', photo.length, file.id]);
  const old = file.url.replace(/v=.*/, 'v=0123456789abcdef');
  await silent(old, 'an older file, asked for before the job has come to it');

  // The job then keeps it clean, under a new address.
  for (const until = Date.now() + 90_000; ; await new Promise((done) => setTimeout(done, 1000))) {
    const [[now]] = await db.query('SELECT cleaned, version FROM files WHERE id = ?', [file.id]);
    if (now.cleaned === 1) { assert.ok(now.version > row.version); break; }
    assert.ok(Date.now() < until, 'never cleaned');
  }
  assert.doesNotMatch((await readFile(at)).toString('latin1'), TELLS);
  const again = await ask('GET', `/files/files/${file.id}`);
  assert.notEqual(again.url, old, 'a copy kept somewhere under the old address is not asked for again');
  await silent(old, 'the old address');

  const blog = await ask('POST', '/content/blogs', { title: 'Walks', handle: `walks-${file.id.slice(0, 8)}` });
  const post = await ask('POST', '/content/blog_posts', {
    blogId: blog.id, title: 'A walk', status: 'published',
    body: `<p>One.</p><p><img src="${file.url}" alt="Hills"></p><p><img src="${file.url}" alt="Trees"></p><p><img src="https://elsewhere.test/a.jpg" alt="Theirs"></p>`,
  });
  const [[{ handle }]] = await db.query('SELECT handle FROM stores WHERE id = ?', [STORE]);
  const visit = () => new Promise((resolve, reject) => {
    require('node:http').get({ port: api.port, path: `/blogs/${blog.handle}/${post.handle}`, headers: { host: `${handle}.localhost:${api.port}` } }, (response) => {
      let text = '';
      response.on('data', (part) => { text += part; }).on('end', () => resolve(text));
    }).on('error', reject);
  });
  const page = await visit();
  const tag = (alt) => new RegExp(`<img[^>]*alt="${alt}"[^>]*>`).exec(page)?.[0] ?? '';
  for (const alt of ['Hills', 'Trees']) {
    assert.match(tag(alt), /srcset="[^"]*400w[^"]*"/, page.slice(0, 2000));
    assert.match(tag(alt), /sizes="/);
    // Turned: higher than wide.
    assert.match(tag(alt), /width="900" height="1200"/);
  }
  assert.doesNotMatch(tag('Hills'), /loading="lazy"/);
  assert.match(tag('Trees'), /loading="lazy"/);
  assert.equal(tag('Theirs'), '<img src="https://elsewhere.test/a.jpg" alt="Theirs">');
  for (const [, address] of tag('Trees').matchAll(/(\S+) \d+w/g)) await silent(address.replaceAll('&amp;', '&').replace(/^.*srcset="/, ''), 'a copy a post names');

  // With a part nobody can read: taken, sent as it is there, and said to the person.
  const box = (type, ...parts) => {
    const body = Buffer.concat(parts.map((part) => Buffer.from(part)));
    const head = Buffer.alloc(8);
    head.writeUInt32BE(body.length + 8);
    head.write(type, 4, 'latin1');
    return Buffer.concat([head, body]);
  };
  const odd = Buffer.from([0, 0, 0, 12, 1, 2, 3, 4, 9, 9, 9, 9]);
  const film = (between) => Buffer.concat([box('ftyp', 'isom', Buffer.alloc(4)), between, box('mdat', 'PICTURES'),
    box('moov', box('mvhd', 'length'), box('udta', box('loci', 'Zoe Example')))]);
  for (const [name, body, keeps, unchecked] of [
    ['odd.jpg', Buffer.concat([photo, Buffer.from('BEHIND')]), Buffer.from('BEHIND'), true],
    ['odd.mp4', film(odd), odd, true],
    ['plain.mp4', film(Buffer.alloc(0)), Buffer.from('PICTURES'), false],
  ]) {
    const taken = await ask('POST', `/files/uploads?name=${name}&alt=x`, body);
    assert.equal(taken.unchecked, unchecked, name);
    // The way for apps: the whole file in the request.
    const whole = await ask('POST', '/files/files', { name, contentBase64: body.toString('base64') });
    assert.equal(whole.unchecked, unchecked, `${name}, from an app`);
    assert.ok((await silent(whole.url, `${name}, from an app`)).includes(keeps));
    assert.equal((await ask('GET', `/files/files/${taken.id}`)).unchecked, unchecked, name);
    const sent = await silent(taken.url, name);
    assert.ok(sent.includes(keeps), name);
    // As it was stored before, by an owner who does nothing.
    const [[stored]] = await db.query('SELECT storage_key FROM files WHERE id = ?', [taken.id]);
    const place = join(root, 'files', STORE, stored.storage_key);
    await writeFile(place, body);
    await db.query('UPDATE files SET cleaned = NULL, content_version = ?, size_bytes = ? WHERE id = ?', ['0123456789abcdef', body.length, taken.id]);
    await silent(taken.url, `${name}, stored before`);
    for (const until = Date.now() + 90_000; ; await new Promise((done) => setTimeout(done, 1000))) {
      const [[now]] = await db.query('SELECT cleaned FROM files WHERE id = ?', [taken.id]);
      if (now.cleaned !== null) { assert.equal(now.cleaned, unchecked ? 2 : 1, name); break; }
      assert.ok(Date.now() < until, `${name}: never looked at`);
    }
    const kept = await readFile(place);
    assert.ok(kept.includes(keeps) && !TELLS.test(kept.toString('latin1')), name);
  }

  // The server fails, and not the file: nothing is said about it, and it is not sent as it is.
  for (const [name, body] of [['shut.jpg', photo], ['shut.mp4', film(Buffer.alloc(0))], ['shut-odd.mp4', film(odd)]]) {
    const shut = await ask('POST', `/files/uploads?name=${name}&alt=x`, body);
    const [[stored]] = await db.query('SELECT storage_key FROM files WHERE id = ?', [shut.id]);
    const place = join(root, 'files', STORE, stored.storage_key);
    await writeFile(place, body);
    await chmod(place, 0o000);
    await db.query('UPDATE files SET cleaned = NULL, content_version = ?, size_bytes = ? WHERE id = ?', ['0123456789abcdef', body.length, shut.id]);
    const answer = await fetch(new URL(shut.url, api.url));
    assert.deepEqual([answer.status, answer.headers.get('cache-control'), answer.headers.get('retry-after'), await answer.text()], [503, 'no-store', '5', ''], name);
    for (const until = Date.now() + 90_000; ; await new Promise((done) => setTimeout(done, 500))) {
      const [[now]] = await db.query('SELECT cleaned FROM files WHERE id = ?', [shut.id]);
      if (now.cleaned !== null) { assert.ok(now.cleaned < 0, `${name}: ${now.cleaned}`); break; }
      assert.ok(Date.now() < until, `${name}: never tried`);
    }
    await chmod(place, 0o600);
    await silent(shut.url, `${name}, when the disk is well again`);
    for (const until = Date.now() + 90_000; ; await new Promise((done) => setTimeout(done, 500))) {
      const [[now]] = await db.query('SELECT cleaned FROM files WHERE id = ?', [shut.id]);
      if (now.cleaned > 0) { assert.equal(now.cleaned, name === 'shut-odd.mp4' ? 2 : 1, name); break; }
      assert.ok(Date.now() < until, `${name}: never taken up again`);
    }
  }
  const folders = [join(root, 'files', STORE), ...(await readdir(join(root, 'files', STORE), { recursive: true, withFileTypes: true }))
    .filter((entry) => entry.isDirectory()).map((entry) => join(entry.parentPath ?? entry.path, entry.name))];
  const [[{ before }]] = await db.query('SELECT COUNT(*) AS `before` FROM files');
  for (const folder of folders) await chmod(folder, 0o500);
  try {
    for (const [path, body] of [['/files/uploads?name=new.jpg', photo], ['/files/uploads?name=new.mp4', film(odd)], ['/files/files', { name: 'new.jpg', contentBase64: photo.toString('base64') }]]) {
      const raw = Buffer.isBuffer(body);
      const answer = await fetch(`${V}${path}`, { method: 'POST', headers: { cookie, ...(raw ? { 'content-type': 'application/octet-stream' } : json) }, body: raw ? body : JSON.stringify(body) });
      const { errors } = await answer.json();
      assert.deepEqual([answer.status, errors[0].reason], [503, 'error.busy'], path);
      assert.ok(Number(answer.headers.get('retry-after')) > 0);
    }
  } finally {
    for (const folder of folders) await chmod(folder, 0o700);
  }
  const [[{ now }]] = await db.query('SELECT COUNT(*) AS `now` FROM files');
  assert.equal(now, before, 'nothing is kept of what was refused');

  // Deleted: gone from the page, and still named in the text that is stored.
  await ask('DELETE', `/files/files/${file.id}`);
  const without = await visit();
  assert.ok(!without.includes(file.id), 'a deleted picture is not asked for');
  assert.match(without, /elsewhere\.test\/a\.jpg/);
  assert.ok((await ask('GET', `/content/blog_posts/${post.id}`)).body.includes(file.id));
});
