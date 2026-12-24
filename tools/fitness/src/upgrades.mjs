/**
 * Fitness · upgrades.mjs
 * Two lists an upgrade depends on, and what a merge or a new line does to them.
 *
 * The shipped lists say which theme files nobody has edited. Two branches that
 * add to the same file leave its name there twice; JavaScript keeps the last
 * one, and a store with an older, untouched file no longer gets the new one.
 *
 * The adopt list says which migrations may find their work already done by an
 * early `db:sync`. One that adds a column and is missing there stops `migrate`
 * on such a database for good. An index does the same, so it is held too.
 * Layer: tooling.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { lineOf, violation } from './context.mjs';

const CLI = 'tools/platform-cli/src';
const SHIPPED_LISTS = [`${CLI}/upgrade-starter-theme.mjs`, `${CLI}/folio-shipped.mjs`];
const ADOPT = `${CLI}/adopt-sync.mjs`;
/** Recorded by hand with `migrate:mark` on such a database, so they never run there. */
const MARKED = new Set(['0001', '0002']);

const NAME = /^[ \t]*(['"])([^'"\n]+)\1[ \t]*:[ \t]*\[/gm;
const ADDS = /\bADD\s+(?:COLUMN|(?:UNIQUE\s+)?(?:INDEX|KEY)|UNIQUE)\b|\bCREATE\s+(?:UNIQUE\s+)?INDEX\b/i;

/** Each name that a list holds a second time, and where. */
export function namedTwice(text) {
  const seen = new Set();
  const twice = [];
  for (const match of text.matchAll(NAME)) {
    if (seen.has(match[2])) twice.push({ name: match[2], line: lineOf(text, match.index + match[0].search(/\S/)) });
    seen.add(match[2]);
  }
  return twice;
}

/** @param files `[{ name, sql }]` @param adopt the text of adopt-sync.mjs */
export function notAdoptable(files, adopt) {
  const list = /ADOPTABLE\s*=\s*new Set\(\[([\s\S]*?)\]\)/.exec(adopt)?.[1];
  if (list === undefined) return null;
  const known = new Set([...list.matchAll(/['"](\d{4})['"]/g)].map((match) => match[1]));
  return files
    .filter(({ name, sql }) => {
      const number = name.slice(0, 4);
      return !MARKED.has(number) && !known.has(number) && ADDS.test(sql.replace(/^\s*--.*$/gm, ''));
    })
    .map(({ name }) => name);
}

const shippedFilesNamedOnce = {
  name: 'shipped-files-named-once',
  description: 'No theme file stands twice in a list of shipped files',
  run(_sources, rootDir) {
    return SHIPPED_LISTS.filter((file) => existsSync(join(rootDir, file))).flatMap((file) =>
      namedTwice(readFileSync(join(rootDir, file), 'utf8')).map(({ name, line }) =>
        violation(file, line, 'shipped-files-named-once', `names ${name} a second time, and only the last one counts: put all its ids in one list`),
      ),
    );
  },
};

const addedColumnsAreAdoptable = {
  name: 'added-columns-are-adoptable',
  description: 'A migration that adds a column or an index can follow an early db:sync',
  run(_sources, rootDir) {
    const directory = join(rootDir, 'migrations');
    if (!existsSync(directory) || !existsSync(join(rootDir, ADOPT))) return [];
    const files = readdirSync(directory)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => ({ name, sql: readFileSync(join(directory, name), 'utf8') }));
    const missing = notAdoptable(files, readFileSync(join(rootDir, ADOPT), 'utf8'));
    if (missing === null) return [violation(ADOPT, 1, 'added-columns-are-adoptable', 'has no list ADOPTABLE that this rule can read')];
    return missing.map((name) =>
      violation(`migrations/${name}`, 1, 'added-columns-are-adoptable',
        `adds a column or an index and is not in ADOPTABLE (${ADOPT}): read that every data step in it may run twice, then add its number`),
    );
  },
};

export const upgradeRules = [shippedFilesNamedOnce, addedColumnsAreAdoptable];
