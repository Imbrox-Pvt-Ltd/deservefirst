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

  const post = async (path, body, type) => {
    const response = await fetch(`${api.url}/2026-01${path}`, {
      method: 'POST',
      headers: { 'content-type': type, ...(cookie ? { cookie } : {}) },
      body,
    });
    return { status: response.status, headers: response.headers, ...(await response.json()) };
  };
  const send = (body) => post('/storefront/editor/themes?name=Large', body, 'application/octet-stream');

  before(async () => {
    api = await startOwnApi('_themes');
    const login = await post('/auth/login', JSON.stringify({ email: 'dev@acme.test', password: 'a-perfectly-fine-passphrase' }), 'application/json');
    cookie = login.headers.get('set-cookie').split(';')[0];
    await post('/auth/switch-store', JSON.stringify({ storeId: login.data.stores[0].id }), 'application/json');
  });
  after(() => api?.stop());

  test('five megabytes are installed', async () => {
    const files = readdirSync(THEME, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .map((path) => ({ path: relative(THEME, path), contents: readFileSync(path) }));
    // Not compressible, so the archive really is this large.
    for (let i = 0; i < 5; i += 1) files.push({ path: `assets/photo-${i}.png`, contents: randomBytes(MEGABYTE) });
    const archive = Buffer.from(await writeZip(files));
    assert.ok(archive.length > 5 * MEGABYTE);
    const sent = await send(archive);
    assert.ok(sent.status < 300, JSON.stringify(sent.errors));
    assert.equal(sent.data.fileCount, files.length);
  });

  test('more than 50 MB is refused in words, not by hanging up', async () => {
    const sent = await send(Buffer.alloc(51 * MEGABYTE));
    assert.equal(sent.status, 422);
    assert.match(sent.errors[0].detail, /50 MB/);
  });

  test('something that is not an archive is refused', async () => {
    assert.equal((await send(Buffer.from('not a zip'))).status, 422);
  });
});
