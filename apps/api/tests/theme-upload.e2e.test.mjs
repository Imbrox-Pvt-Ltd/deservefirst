/**
 * apps/api · tests/theme-upload.e2e.test.mjs
 * A theme larger than a megabyte arrives whole over HTTP, and one that is too
 * large is told so while it is still being sent.
 *
 * On an API of its own, because every theme it adds stays.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { request } from 'node:http';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { after, before, describe, test } from 'node:test';

import { OWN_API_NEEDS, OWN_API_WANTED, startOwnApi } from './own-api.mjs';
import { ROOT } from './stack.mjs';

const { writeZip } = createRequire(import.meta.url)(join(ROOT, 'apps/api/dist/core/archive/write-zip.js'));
const THEME = join(ROOT, 'tools/platform-cli/blog-theme');
const MEGABYTE = 1024 * 1024;

describe('a theme sent as a file', { skip: OWN_API_WANTED ? false : `set ${OWN_API_NEEDS}` }, () => {
  let api;
  let cookie;

  const post = async (path, body, type, more = {}) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method: 'POST',
      headers: { 'content-type': type, ...(cookie ? { cookie } : {}), ...more },
      body,
    });
    return { status: response.status, headers: response.headers, ...(await response.json()) };
  };
  const send = (body, more) => post('/storefront/editor/themes?name=Large', body, 'application/octet-stream', more);
  const count = async () => {
    const answer = await fetch(`${api.url}/2026-01/storefront/editor/themes`, { headers: { cookie } });
    return (await answer.json()).data.themes.length;
  };
  const theme = () =>
    readdirSync(THEME, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => ({ path: relative(THEME, path), contents: readFileSync(path) }));

  before(async () => {
    api = await startOwnApi('_themes');
    const login = await post('/auth/login', JSON.stringify({ email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' }), 'application/json');
    cookie = login.headers.get('set-cookie').split(';')[0];
    await post('/auth/switch-store', JSON.stringify({ storeId: login.data.stores[0].id }), 'application/json');
  });
  after(() => api?.stop());

  test('five megabytes are installed', async () => {
    const files = theme();
    const before = await count();
    // Not compressible, so the archive really is this large.
    for (let i = 0; i < 5; i += 1) files.push({ path: `assets/photo-${i}.png`, contents: randomBytes(MEGABYTE) });
    const archive = await writeZip(files);
    assert.ok(archive.length > 5 * MEGABYTE);
    const sent = await send(archive);
    assert.ok(sent.status < 300, JSON.stringify(sent.errors));
    assert.equal(sent.data.fileCount, files.length);
    assert.equal(sent.data.name, 'Large');
    assert.equal(await count(), before + 1);
  });

  test('more than 50 MB is refused in words, not by hanging up', async () => {
    const sent = await send(Buffer.alloc(51 * MEGABYTE));
    assert.equal(sent.status, 422);
    assert.match(sent.errors[0].detail, /50 MB/);
  });

  test('one that unpacks beyond 100 MB is refused, and told that', async () => {
    const before = await count();
    const blank = Buffer.alloc(15 * MEGABYTE);
    const archive = await writeZip([...theme(), ...[...'abcdefgh'].map((name) => ({ path: `assets/${name}.png`, contents: blank }))]);
    assert.ok(archive.length < 5 * MEGABYTE, 'small enough to be let in by its size');
    const sent = await send(archive);
    assert.equal(sent.status, 422);
    assert.equal(sent.errors[0].reason, 'themes.error.install.too-large');
    assert.equal(await count(), before);
  });

  test('a connection cut half way adds nothing, and the next upload works', async () => {
    const before = await count();
    const archive = await writeZip([...theme(), { path: 'assets/photo.png', contents: randomBytes(6 * MEGABYTE) }]);
    await new Promise((resolve) => {
      const sending = request(`${api.url}/2026-01/storefront/editor/themes`, {
        method: 'POST',
        headers: { cookie, 'content-type': 'application/octet-stream', 'content-length': archive.length },
      });
      sending.on('error', resolve).on('close', resolve);
      sending.write(archive.subarray(0, archive.length / 2), () => sending.destroy());
    });
    await new Promise((resolve) => setTimeout(resolve, 500));
    assert.equal(await count(), before);
    assert.ok((await send(archive)).status < 300);
    assert.equal(await count(), before + 1);
  });

  test('a page of another store adds nothing to the one that is open', async () => {
    const before = await count();
    const sent = await send(await writeZip(theme()), { 'x-store-handle': 'not-the-open-store' });
    assert.equal(sent.status, 412, JSON.stringify(sent));
    assert.equal(await count(), before);
    const signedOut = await send(await writeZip(theme()), { cookie: '' });
    assert.ok(signedOut.status >= 400 && signedOut.status < 500, `nor does somebody signed out: ${signedOut.status}`);
    assert.equal(signedOut.data, null);
    assert.equal(await count(), before);
  });

  test('something that is not an archive is refused', async () => {
    assert.equal((await send(Buffer.from('not a zip'))).status, 422);
  });

  test('a theme with a syntax error is refused by file, line and reason, for a reader in any language', async () => {
    const before = await count();
    const sent = await send(await writeZip([...theme(), { path: 'sections/mine.liquid', contents: Buffer.from('<p>One</p>\n{% if x %}') }]));
    assert.equal(sent.status, 422);
    assert.equal(sent.errors[0].reason, 'themes.error.install.will-not-run');
    const { pointer, reason, params, detail } = sent.errors[1];
    assert.deepEqual({ pointer, reason, params, detail }, {
      pointer: 'sections/mine.liquid:2', reason: 'themes.problem.notClosed', params: { tag: '{% if x %}' }, detail: '{% if x %} is never closed',
    });
    assert.equal(await count(), before);
  });
});
