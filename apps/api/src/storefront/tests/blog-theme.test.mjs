/**
 * Storefront · tests/blog-theme.test.mjs
 * The theme a new store opens with, held to what the platform asks of any theme.
 *
 * It is installed by a machine for people who never chose it, so nobody is
 * there to notice a missing translation or a section the editor cannot open.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { readZip, writeZip } from '../../../dist/core/archive/index.js';
import {
  DefaultThemeService,
  PublishService,
  InMemoryDraftStore,
  ThemeInstallService,
  ThemeSchemas,
  readWholeTheme,
} from '../../../dist/storefront/application/index.js';
import { flattenTranslations, resolveCompatMap } from '../../../dist/storefront/domain/index.js';
import { FilesystemThemeSource, InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';

const ROOT = join(import.meta.dirname, '../../../../../tools/platform-cli/blog-theme');
const source = new FilesystemThemeSource(ROOT);
const read = (path) => readFileSync(join(ROOT, path), 'utf8');
const words = (file) => flattenTranslations(JSON.parse(read(`locales/${file}`)));
const liquid = ['layout', 'sections', 'snippets']
  .flatMap((dir) => readdirSync(join(ROOT, dir)).map((name) => `${dir}/${name}`))
  .filter((path) => path.endsWith('.liquid'));

function memory() {
  const versions = new Map();
  const themes = [];
  return {
    themes,
    versions: {
      write: async (id, ref, files) => void versions.set(`${id}/${ref}`, files),
      has: async (id, ref) => versions.has(`${id}/${ref}`),
      sourceFor: (id, ref) =>
        new InMemoryThemeSource(
          Object.fromEntries(versions.get(`${id}/${ref}`).map((file) => [file.path, String(file.contents)])),
        ),
    },
    repository: {
      all: async () => themes,
      byId: async (id) => themes.find((theme) => theme.id === id) ?? null,
      mainTheme: async () => themes.find((theme) => theme.role === 'main') ?? null,
      history: async () => [],
      create: async (input) => void themes.push({ ...input, role: 'unpublished' }),
      applyRoleChange: async ({ promote, demote }) => {
        for (const theme of themes) {
          if (theme.id === promote.themeId) Object.assign(theme, { role: 'main', versionRef: promote.versionRef });
          if (theme.id === demote?.themeId) theme.role = 'unpublished';
        }
      },
    },
  };
}

test('the theme passes the same install a merchant’s upload does', async () => {
  const { versions, repository } = memory();
  const compat = resolveCompatMap(
    JSON.parse(readFileSync(join(import.meta.dirname, '../config/theme-compat.json'), 'utf8')),
    'deservefirst',
  );
  const installed = await new ThemeInstallService(versions, repository, compat, () => 'thm_1').install(
    await writeZip(await readWholeTheme(source)),
    'Folio',
  );
  assert.ok(installed.fileCount > 40);
  assert.deepEqual(installed.warnings, []);
});

test('English and French say the same things, and every key a file asks for exists', () => {
  for (const [en, fr] of [
    ['en.default.json', 'fr.json'],
    ['en.default.schema.json', 'fr.schema.json'],
  ]) {
    assert.deepEqual(Object.keys(words(en)).sort(), Object.keys(words(fr)).sort());
  }

  const strings = Object.keys(words('en.default.json'));
  const labels = words('en.default.schema.json');
  for (const path of liquid) {
    const text = read(path);
    for (const [, key] of text.matchAll(/'([a-z_]+(?:\.[a-z_0-9]+)+)'\s*\|\s*t\b/g)) {
      assert.ok(strings.some((known) => known === key || known.startsWith(`${key}.`)), `${path}: ${key}`);
    }
    for (const [, key] of text.matchAll(/"t:([\w.]+)"/g)) assert.ok(labels[key], `${path}: ${key}`);
  }
});

test('a tag links to its own posts: only the blog knows which address is free', () => {
  // `tag | handle` gives C++ and C# the same address, so one opened the other's.
  const linking = liquid.filter((path) => /blog_tag_url: blog/.test(read(path)));
  assert.deepEqual(linking.sort(), ['sections/main-article.liquid', 'sections/main-blog.liquid']);
  for (const path of liquid) assert.doesNotMatch(read(path), /\/tagged\//, path);
});

test('a link to a commerce area is written only where that area exists', () => {
  for (const path of liquid) {
    if (/main-(cart|product|collection|list-collections)/.test(path)) continue;
    for (const line of read(path).split('\n')) {
      if (!/href="\{\{ routes\.(cart|collections|account)/.test(line)) continue;
      const before = read(path).slice(0, read(path).indexOf(line));
      assert.match(before.split('{%- endif %}').pop(), /(if|and) routes\.\w+_url/, path);
    }
  }
});

test('the editor can open every section, in the viewer’s language', async () => {
  const schemas = await ThemeSchemas.read(source, 'fr-CA');
  assert.deepEqual(schemas.unusable(), []);
  assert.equal(schemas.schemaFor('featured-posts').name, 'Articles de blog à la une');
  assert.ok(schemas.addable('index').some((entry) => entry.type === 'featured-posts'));
  assert.ok(!schemas.addable('index').some((entry) => entry.type === 'header'));
});

test('a new store gets the theme live, once', async () => {
  const { versions, repository, themes } = memory();
  let next = 0;
  const service = new DefaultThemeService({ name: 'Folio', source }, versions, () => `thm_${++next}`);

  assert.deepEqual(await service.provide(repository), { themeId: 'thm_1' });
  assert.equal(themes[0].role, 'main');
  assert.equal(await service.provide(repository), null);
  assert.equal(themes.length, 1);
});

test('provisioning interrupted before publishing is finished, not repeated', async () => {
  const { versions, repository, themes } = memory();
  themes.push({ id: 'thm_half', name: 'Folio', role: 'unpublished', versionRef: 'v_1' });
  await new DefaultThemeService({ name: 'Folio', source }, versions, () => 'thm_new').provide(repository);
  assert.deepEqual(themes.map((theme) => [theme.id, theme.role]), [['thm_half', 'main']]);
});

test('a store that already chose a theme keeps it', async () => {
  const { versions, repository, themes } = memory();
  themes.push({ id: 'thm_own', name: 'Mine', role: 'unpublished', versionRef: 'v_1' });
  const service = new DefaultThemeService({ name: 'Folio', source }, versions, () => 'thm_new');
  assert.equal(await service.provide(repository), null);
  assert.equal(themes.length, 1);
});

test('an archive survives being written and read back, bytes included', async () => {
  const image = Buffer.from([0x89, 0x50, 0xff, 0x00, 0xfe]);
  const [first, second] = readZip(
    await writeZip([
      { path: 'assets/é.txt', contents: 'réel' },
      { path: 'assets/a.png', contents: image },
    ]),
  );
  assert.equal(first.contents.toString('utf8'), 'réel');
  assert.deepEqual(second.contents, image);
  await assert.rejects(writeZip([{ path: '../escape', contents: '' }]));
});

test('publishing an edit keeps a theme’s pictures intact', async () => {
  const image = Buffer.from([0x89, 0x50, 0xff, 0x00, 0xfe]);
  const template = JSON.stringify({ sections: { a: { type: 'a', settings: {} } }, order: ['a'] });
  const files = {
    'layout/theme.liquid': '{{ content_for_layout }}',
    'sections/a.liquid': 'A',
    'templates/index.json': template,
  };
  const base = new InMemoryThemeSource({ ...files, 'assets/a.png': 'x' });
  const theme = Object.assign(Object.create(base), {
    readBytes: async (path) => (path === 'assets/a.png' ? image : Buffer.from(files[path] ?? '')),
  });
  const { repository, themes } = memory();
  themes.push({ id: 'thm_1', name: 'T', role: 'main', versionRef: 'v_1' });
  let written = [];
  const drafts = new InMemoryDraftStore();
  await drafts.write('thm_1', { templatePath: 'templates/index.json', sections: [], version: 2 });
  await new PublishService(
    repository,
    { write: async (_id, _ref, all) => void (written = all), has: async () => false },
    drafts,
    async () => {},
  ).publish({ themeId: 'thm_1', source: theme });
  assert.deepEqual(written.find((file) => file.path === 'assets/a.png').contents, image);
});
