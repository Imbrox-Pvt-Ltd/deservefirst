/**
 * Slow patterns · tests/slow-patterns.test.mjs
 * No text from outside can hold the platform up.
 *
 * Every pattern in the code that runs for other people is given the texts that
 * are worst for it, at growing lengths. One whose time grows faster than its
 * text fails here, unless a comment beside it says what keeps its text short:
 *
 *   // slow-pattern: cut to 40 characters above.
 *
 * That a render thread is stopped, or a page has a largest size, is no short
 * text. A pattern kept for such a reason is tried too, and fails when twice the
 * text takes about eight times as long.
 *
 * A pattern put together at run time cannot be tried, so a comment beside it
 * says whose words it is made of:
 *
 *   // pattern-from: a tag name on our own list.
 *
 * Our own tools read our own files, and are not looked at.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { validateMetafieldValue } from '../../../apps/api/dist/core/entity-toolkit/index.js';
import { patternsIn } from '../src/find.mjs';
import { slownessOf, steepnessOf } from '../src/measure.mjs';

const root = join(import.meta.dirname, '../../..');
const FOLDERS = ['apps/api/src', 'apps/web', 'packages'];

/** Slow, and of modules that are switched off. To be fixed before each is made public. */
const SWITCHED_OFF = {
  catalog: ['apps/api/src/modules/catalog/domain/product-import.ts', 'apps/web/components/ProductDetail.tsx'],
  orders: ['apps/api/src/modules/orders/infrastructure/request.repository.ts'],
  'products on the storefront': ['apps/api/src/storefront/engine/filters/commerce.ts'],
};
/** The engine's own reading of a tag. It runs on a render thread, which is stopped when a page takes too long. */
const ENGINE = String.raw`apps/api/src/storefront/engine/liquid.ts ([A-Za-z_][\w-]*)\s*:`;
const switchedOff = new Set(Object.values(SWITCHED_OFF).flat());

const patterns = patternsIn(root, FOLDERS);
const where = ({ file, line }) => `${file}:${line}`;

test('the measure knows a slow pattern from a quick one', () => {
  const slow = [
    ['x+$'], ['^(a+)+$'], ['^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$'], ['<a\\b[^>]*?\\shref=', 'gi'],
  ];
  const quick = [['^x+'], ['[^a-z0-9]+', 'g'], ['^<[^>]*>'], ['<[^<>]*>', 'g'], ['\\bterm\\b', 'i'], ['^\\d{4}-\\d{2}$'], ['[&<>"]', 'g']];
  assert.deepEqual(slow.filter((pattern) => slownessOf(...pattern) === null), []);
  assert.deepEqual(quick.filter((pattern) => slownessOf(...pattern) !== null), []);
});

test('no pattern takes longer and longer over a longer text', () => {
  assert.ok(patterns.length > 500, `only ${patterns.length} patterns were found`);
  const known = new Map();
  const slow = [];
  for (const pattern of patterns) {
    if (pattern.built || pattern.note?.kind === 'slow-pattern' || switchedOff.has(pattern.file)) continue;
    if (`${pattern.file} ${pattern.source}` === ENGINE) continue;
    const key = `${pattern.source}/${pattern.flags}`;
    if (!known.has(key)) known.set(key, slownessOf(pattern.source, pattern.flags));
    const found = known.get(key);
    if (found) slow.push(`${where(pattern)}  /${pattern.source}/${pattern.flags}  ${JSON.stringify(found.attack).slice(0, 120)}`);
  }
  assert.deepEqual(slow, [], 'Rewrite it, or cut its text and say so beside it: `// slow-pattern: <what keeps it short>`');
});

test('a pattern kept because its thread is stopped is not of the worst kind', () => {
  assert.ok(steepnessOf('<script\\b[^>]*application\\/ld\\+json[^>]*>[\\s\\S]*?<\\/script>', 'gi'), 'the measure knows one');
  assert.equal(steepnessOf('<[^>]*>', 'g'), null, 'and one that is only slow');
  const kept = patterns.filter(({ built, note }) => !built && note?.kind === 'slow-pattern' && /LARGEST_PAGE|render thread/.test(JSON.stringify(note)));
  assert.ok(kept.length > 0);
  const steep = kept.filter(({ source, flags }) => steepnessOf(source, flags) !== null);
  assert.deepEqual(steep.map((pattern) => `${where(pattern)}  /${pattern.source}/${pattern.flags}`), []);
});

test('a pattern put together at run time says whose words it is made of', () => {
  const silent = patterns.filter((pattern) => pattern.built && pattern.note === null);
  assert.deepEqual(
    silent.map((pattern) => `${where(pattern)}  ${pattern.built.slice(0, 120)}`), [],
    'Say it beside the pattern: `// pattern-from: <whose words>`. What a merchant wrote goes to `bounded-pattern.ts`.',
  );
});

test('text comes in only where it is counted', () => {
  const lines = execFileSync(
    'git',
    ['grep', '-hnoE', '--untracked', '--heading', '--full-name',
      String.raw`addContentTypeParser|req(uest)?\.raw|req(uest)?\.(text|json|formData|arrayBuffer|blob)\(|req(uest)?\.body\?*\.getReader|bodyLimit: [^,}]+`,
      '--', 'apps/api/src/*.ts', 'apps/web/*.ts', 'apps/web/*.tsx', ':!*/tests/*'],
    { cwd: root, encoding: 'utf8' },
  ).split('\n');
  const doors = {};
  let file = '';
  for (const line of lines) {
    const found = /^\d+:(.*)$/.exec(line);
    if (!found) file = line;
    else (doors[file] ??= {})[found[1].trim()] = (doors[file][found[1].trim()] ?? 0) + 1;
  }
  assert.deepEqual(doors, {
    // JSON and forms, both counted by `assertTextFits`; storefront forms, stopped at 128 KB; files.
    // The last three of `request.raw` read nothing: is anybody still there, is it coming fast enough, did it break off.
    'apps/api/src/main.ts': { addContentTypeParser: 3, 'bodyLimit: 128 * 1024': 1, 'request.raw': 6, 'bodyLimit: route.bodyLimit': 2 },
    'apps/api/src/core/http/translation-routes.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 1 },
    'apps/api/src/modules/catalog/api/catalog.controller.ts': { 'bodyLimit: 1024 * 1024': 1 },
    'apps/api/src/modules/content/api/blog.routes.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 2 },
    'apps/api/src/modules/content/api/content.controller.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 5 },
    'apps/api/src/modules/content/api/entry-history.routes.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 1 },
    'apps/api/src/modules/content/api/entry-import.routes.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 1 },
    'apps/api/src/modules/content/api/entry-index.routes.ts': { 'bodyLimit: RICH_TEXT_REQUEST_BYTES': 1 },
    // Bytes of a file, never matched against a pattern before they are checked.
    'apps/api/src/modules/files/api/files.controller.ts': {
      'bodyLimit: COUNTED_ON_ARRIVAL': 2, 'bodyLimit: Math.ceil(MAX_FILE_BYTES * 1.4)': 1,
    },
    // A theme archive, counted as it arrives.
    'apps/api/src/storefront/api/editor.controller.ts': { 'bodyLimit: Number.MAX_SAFE_INTEGER': 1 },
    // An email template: its length, 20,000 characters, is asked before anything else reads it.
    'apps/api/src/storefront/api/notifications.controller.ts': { 'bodyLimit: TEMPLATE_BYTES': 2 },
    'apps/api/src/storefront/api/redirects.controller.ts': { 'bodyLimit: 1024 * 1024': 1 },
    'apps/web/app/store/[handle]/save/route.ts': { 'request.body?.getReader': 1 },
  }, 'A new way in, or a larger one: count what arrives there, then add it here.');

  const main = readFileSync(join(root, 'apps/api/src/main.ts'), 'utf8');
  assert.match(main, /addHook\('preValidation', async \(request\) => assertTextFits\(request\.body\)\)/);
  assert.match(main, /if \(addressFits\(/);
});

test('a pattern a merchant wrote never reaches the ordinary engine', () => {
  const field = (regex) => ({ namespace: 'custom', key: 'code', type: 'single_line_text', validation: { regex } });
  // Right at once in linear time. The ordinary engine tries 2^60 ways through the first half before the second.
  validateMetafieldValue(field('^(?:(?:a+)+b|a+!)$'), `${'a'.repeat(60)}!`);
  assert.throws(() => validateMetafieldValue(field('^(?:a+)+$'), `${'a'.repeat(60)}!`));
  // Merely square: a time limit ends the ordinary engine before it gets to the last character.
  validateMetafieldValue(field('x*y|!$'), `${'x'.repeat(65_536)}!`);
});
