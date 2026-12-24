/**
 * Storefront · tests/theme-json.test.mjs
 * Comments and a last comma in a theme's JSON: read, and nothing else forgiven.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ThemeInstallService, ThemeSchemas } from '../../../dist/storefront/application/index.js';
import {
  ThemeJsonError, openDocument, readThemeJson, resolveCompatMap, serialiseDocument, themeSettingsSchema,
} from '../../../dist/storefront/domain/index.js';
import { InMemoryThemeSource } from '../../../dist/storefront/infrastructure/index.js';
import { COMMENTED, TOP } from './support/commented-theme.mjs';
import { siteOn } from './support/theme-site.mjs';

test('comments and a last comma are read past, and a string that looks like one is whole', () => {
  const cases = [
    ['/* a */ {"a": 1} // end', { a: 1 }],
    ['{"a": [1, 2, /* last */ ], // more\n }', { a: [1, 2] }],
    ['{"a": "/* b */ // c", "d": "\\"/*", "e": ",}",}', { a: '/* b */ // c', d: '"/*', e: ',}' }],
    ['{"u": "https://a.test/b",// c\r\n"v": [ [ ], { }, ]}', { u: 'https://a.test/b', v: [[], {}] }],
    ['/**/[/***/]//', []],
  ];
  for (const [source, value] of cases) assert.deepEqual(readThemeJson(source), value, source);
});

test('anything else that is wrong is refused, on the line it has in the file', () => {
  const cases = [
    [`${TOP}{\n  "a": 1\n  "b": 2\n}`, 7],
    [`${TOP}{\n  "a": tru,\n  "b": 2\n}`, 6],
    [`${TOP}{\n  "a": nope\n}`, 6],
    [`${TOP}{\n  // one\n  "a": [,]\n}`, 7],
    [`${TOP}{\n  "a": [1,,]\n}`, 6],
    [`${TOP}{\n  "a": 1,\n\n`, 6],
    ['{ "a": 1 }\n\n/* never closed', 3],
    ['{ "a": 1 / 2 }', 1],
    ["{\n 'a': 1 }", 2],
    ['{,}', 1],
    [',', 1],
    ['// only words', 1],
    ['', 1],
  ];
  for (const [source, line] of cases) {
    assert.throws(() => readThemeJson(source), (error) => {
      assert.ok(error instanceof ThemeJsonError, String(error));
      assert.equal(error.line, line, `${JSON.stringify(source)}: ${error.message}`);
      return true;
    });
  }
});

test('a large file is read in time that grows with its size', () => {
  const started = performance.now();
  for (const piece of ['/', '/*', '/* ', '//', '/* */', ',', '"', '[', '\\', '/**/,']) {
    try {
      readThemeJson(`[${piece.repeat(1_000_000 / piece.length)}`);
    } catch (error) {
      assert.ok(error instanceof ThemeJsonError, piece);
    }
  }
  assert.ok(performance.now() - started < 5000);
});

test('a theme with comments in every kind of file is taken, shown and opened in the editor', async () => {
  const compat = resolveCompatMap({ filters: {}, objects: {}, tags: {} }, 'deservefirst');
  const service = new ThemeInstallService({}, {}, compat, () => 'thm');
  assert.deepEqual(service.check(Object.entries(COMMENTED).map(([path, contents]) => ({ path, contents }))), []);

  const theme = new InMemoryThemeSource(COMMENTED);
  const { html } = await siteOn(theme).get('/');
  assert.deepEqual([...html.matchAll(/<h2>(.*?)<\/h2>/g)].map(([, words]) => words), ['Top bar', 'Home /* page */', 'Default']);
  assert.match(html, /<b>Hello \/\/ you<\/b>/);
  assert.match(html, /<i>https:\/\/example\.test\/\* not a comment \*\/ \/\/ nor this<\/i>/);

  const schemas = await ThemeSchemas.read(theme, 'en');
  assert.equal(schemas.schemaFor('words').name, 'Some words');
  assert.equal(schemas.failures.size, 0);
  assert.deepEqual(themeSettingsSchema(COMMENTED['config/settings_schema.json']).settings.map(({ type }) => type), ['header', 'text']);
});

test('a saved file has the same entries and no comment, as the reference product saves it', () => {
  for (const path of ['templates/index.json', 'sections/top.json', 'config/settings_data.json']) {
    const { sections, extra } = openDocument(path, COMMENTED[path]);
    const saved = serialiseDocument({ templatePath: path, sections, extra });
    assert.doesNotMatch(saved, /theme editor/);
    assert.deepEqual(openDocument(path, saved), { sections, extra }, path);
  }
});

test('a mistake in a schema is named by its line in the section', () => {
  const compat = resolveCompatMap({ filters: {}, objects: {}, tags: {} }, 'deservefirst');
  const files = { ...COMMENTED, 'sections/words.liquid': '<p>One</p>\n\n{% schema %}\n{\n  // a name\n  "name" "Words"\n}\n{% endschema %}' };
  assert.throws(
    () => new ThemeInstallService({}, {}, compat, () => 'thm').check(Object.entries(files).map(([path, contents]) => ({ path, contents }))),
    (error) => {
      assert.deepEqual(error.problems.map(({ path, key }) => [path, key]), [['sections/words.liquid:6', 'themes.problem.json']]);
      return true;
    },
  );
});
