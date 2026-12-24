/**
 * Platform CLI · tests/shipped-words.test.mjs
 * An update keeps a file somebody edited and brings new language files. So each
 * word that any earlier version of our themes asks for must still be in them.
 *
 * Read from the history of this repository, development versions included.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { FOLIO_SHIPPED } from '../src/folio-shipped.mjs';
import { SHIPPED } from '../src/upgrade-starter-theme.mjs';

const THEMES = join(import.meta.dirname, '..');
const git = (args, input) =>
  execFileSync('git', args, { cwd: THEMES, input, maxBuffer: 1 << 28, stdio: ['pipe', 'pipe', 'ignore'] });

/** A copy of the code without its history has nothing to compare with. */
function withoutHistory() {
  try {
    return String(git(['rev-parse', '--is-shallow-repository'])).trim() === 'false' ? false : 'only a part of the history is here';
  } catch {
    return 'not a git checkout';
  }
}

/** Each version of each file: the ones in the shipped lists, and every one there has been. */
function versionsOf(theme, shipped) {
  const paths = new Map(Object.entries(shipped).flatMap(([path, ids]) => ids.map((id) => [id, path])));
  const log = String(git(['log', '--no-renames', '--raw', '--no-abbrev', '--format=', '--', theme]));
  for (const [, id, path] of log.matchAll(/^:\S+ \S+ \S+ (\S+) [AM]\t(.+)$/gm)) paths.set(id, path.slice(path.indexOf(`${theme}/`) + theme.length + 1));
  const wanted = [...paths].filter(([, path]) => path.endsWith('.liquid') || /^(templates|sections|config)\/.*\.json$/.test(path));
  const all = git(['cat-file', '--batch'], wanted.map(([id]) => `${id}\n`).join(''));
  let at = 0;
  return wanted.map(([id, path]) => {
    const start = all.indexOf('\n', at) + 1;
    const [, kind, size] = String(all.subarray(at, start)).trim().split(' ');
    assert.equal(kind, 'blob', `${path} ${id} is in a shipped list and not in the history`);
    at = start + Number(size) + 1;
    return { path, id, source: String(all.subarray(start, start + Number(size))) };
  });
}

const MONTHS = Array.from({ length: 12 }, (_, month) => `dates.months.m${month + 1}`);

/** `'a.b' | t` in a template, a word put together from a month, and `"t:a.b"` in a schema. */
function wordsIn(source) {
  const words = [...source.matchAll(/(['"])([\w-]+(?:\.[\w-]+)+)\1\s*\|\s*t\b/g)].map(([, , word]) => ['', word]);
  const labels = [...source.matchAll(/"t:([^"]+)"/g)].map(([, word]) => ['.schema', word]);
  return [...words, ...labels, ...(source.includes("'dates.months.m'") ? MONTHS.map((word) => ['', word]) : [])];
}

for (const [theme, shipped, most] of [['seed-theme', SHIPPED, 50], ['blog-theme', FOLIO_SHIPPED, 80]]) {
  test(`${theme}: today's language files have each word an earlier version asks for`, { skip: withoutHistory() }, () => {
    const files = Object.fromEntries(['en.default', 'fr'].flatMap((language) => ['', '.schema'].map((kind) => [
      `${language}${kind}`, JSON.parse(readFileSync(join(THEMES, theme, `locales/${language}${kind}.json`), 'utf8')),
    ])));
    const asked = new Set();
    const missing = new Set();
    for (const { path, id, source } of versionsOf(theme, shipped)) {
      for (const [kind, word] of wordsIn(source)) {
        asked.add(word);
        for (const language of ['en.default', 'fr']) {
          const found = word.split('.').reduce((group, key) => group?.[key], files[`${language}${kind}`]);
          if (found === undefined) missing.add(`${language}${kind}: ${word} (${path} ${id.slice(0, 8)})`);
        }
      }
    }
    assert.ok(asked.size > most, `only ${asked.size} words were found`);
    assert.deepEqual([...missing], []);
  });
}
