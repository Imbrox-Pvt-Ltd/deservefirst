/**
 * Storefront · tests/theme-install.test.mjs
 * Upload-time schema validation, which used to have no production caller.
 *
 * `assertSchemaValid` was tested in isolation and never run when a theme was
 * installed, so a nameless section or a `<script>` wrapper uploaded as though
 * it were fine. These tests go through `ThemeInstallService`, which is the
 * production path.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { crc32 } from 'node:zlib';
import { test } from 'node:test';

import { ThemeInstallService, ThemeInstallError } from '../../../dist/storefront/application/index.js';
import { resolveCompatMap } from '../../../dist/storefront/domain/index.js';

const compat = resolveCompatMap({ filters: {}, objects: {}, tags: {} }, 'deservefirst');

function storedZip(files) {
  const locals = [];
  const centrals = [];
  let offset = 0;

  for (const [name, contents] of Object.entries(files)) {
    const nameBuf = Buffer.from(name, 'utf8');
    const data = Buffer.from(contents, 'utf8');
    const crc = crc32(data) >>> 0;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(0, 6);
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(0, 8);
    central.writeUInt16LE(0, 10);
    central.writeUInt16LE(0, 12);
    central.writeUInt16LE(0, 14);
    central.writeUInt32LE(crc, 16);
    central.writeUInt32LE(data.length, 20);
    central.writeUInt32LE(data.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt16LE(0, 30);
    central.writeUInt16LE(0, 32);
    central.writeUInt16LE(0, 34);
    central.writeUInt16LE(0, 36);
    central.writeUInt32LE(0, 38);
    central.writeUInt32LE(offset, 42);

    locals.push(local, nameBuf, data);
    centrals.push(central, nameBuf);
    offset += local.length + nameBuf.length + data.length;
  }

  const centralDir = Buffer.concat(centrals);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(centralDir.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);

  return Buffer.concat([...locals, centralDir, end]);
}

function installer() {
  const versions = {
    written: [],
    async write(themeId, versionRef, files) {
      this.written.push({ themeId, versionRef, files });
    },
    async has() {
      return false;
    },
    sourceFor() {
      throw new Error('install does not read a version back');
    },
  };
  const themes = {
    rows: [],
    async all() {
      return this.rows;
    },
    async create(row) {
      this.rows.push(row);
    },
  };
  const service = new ThemeInstallService(versions, themes, compat, () => 'thm_test');
  return { service, versions, themes };
}

const validTheme = {
  'layout/theme.liquid': '{{ content_for_layout }}',
  'sections/hero.liquid': '<h1>Hi</h1>{% schema %}{"name":"Hero"}{% endschema %}',
  'templates/index.json': '{"sections":{"hero":{"type":"hero"}},"order":["hero"]}',
};

test('a theme whose schemas are valid installs unpublished', async () => {
  const { service, versions, themes } = installer();
  const installed = await service.install(storedZip(validTheme), 'Valid');

  assert.equal(installed.themeId, 'thm_test');
  assert.equal(versions.written.length, 1);
  assert.equal(themes.rows.length, 1);
});

test('a schema the editor cannot use refuses the upload and stores nothing', async () => {
  /**
   * The production caller B82-044 found missing. A nameless section used to
   * install, because nothing parsed `{% schema %}` on the way in.
   */
  const { service, versions, themes } = installer();
  const archive = storedZip({
    ...validTheme,
    'sections/hero.liquid': '<h1>Hi</h1>{% schema %}{"tag":"script"}{% endschema %}',
  });

  await assert.rejects(() => service.install(archive, 'Broken'), (error) => {
    assert.equal(error instanceof ThemeInstallError, true);
    assert.equal(error.code, 'will-not-run');
    assert.ok(error.problems.length > 0, 'the refusal names the schema problem');
    return true;
  });

  assert.equal(versions.written.length, 0, 'nothing is stored when the schema is refused');
  assert.equal(themes.rows.length, 0);
});

test('a second theme with the same name in its files gets a number', async () => {
  const { service, themes } = installer();
  for (let time = 0; time < 3; time++) await service.install(storedZip(validTheme), 'Folio');
  await service.install(storedZip(validTheme), 'folio');
  await service.install(storedZip(validTheme), 'x'.repeat(50));
  await service.install(storedZip(validTheme), 'x'.repeat(50));
  assert.deepEqual(
    themes.rows.map(({ name }) => name),
    ['Folio', 'Folio 2', 'Folio 3', 'folio 4', 'x'.repeat(50), `${'x'.repeat(48)} 2`],
  );
});
