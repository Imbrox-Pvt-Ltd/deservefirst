/**
 * Fitness · migrations.mjs
 * One number, one migration.
 *
 * Branches written side by side all reach for the next free number, and a merge
 * keeps both files without a conflict, because their names differ. `migrate`
 * records by number, so the second would fail on the customer's database rather
 * than here. The same file under two numbers is what renumbering by copying
 * leaves behind. A number nobody used is no fault: `migrate` reads the order,
 * not the count.
 * Layer: tooling.
 */

import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

import { violation } from './context.mjs';

const NAMED = /^(\d{4})_[a-z0-9_]+\.sql$/;

/** What it does, without what it says about itself. */
const bodyOf = (sql) =>
  sql
    .replace(/^\s*--.*$/gm, '')
    .replace(/\s+/g, ' ')
    .trim();

/** @param files `[{ name, sql }]` */
export function migrationFaults(files) {
  const numbers = new Map();
  const bodies = new Map();
  const faults = [];
  for (const { name, sql } of [...files].sort((a, b) => (a.name < b.name ? -1 : 1))) {
    const number = NAMED.exec(name)?.[1];
    if (!number) {
      faults.push({ name, message: 'is not named like 0012_what_it_does.sql, so `migrate` never runs it' });
      continue;
    }
    if (numbers.has(number)) {
      faults.push({ name, message: `has the number of ${numbers.get(number)}: give the later one the next free number` });
    } else numbers.set(number, name);

    const body = bodyOf(sql);
    if (body === '') continue;
    if (bodies.has(body)) {
      faults.push({ name, message: `does exactly what ${bodies.get(body)} does: keep one of them` });
    } else bodies.set(body, name);
  }
  return faults;
}

export const migrationNumbers = {
  name: 'migration-numbers',
  description: 'Every migration has a number and a body of its own',
  run(_sources, rootDir) {
    const directory = join(rootDir, 'migrations');
    if (!existsSync(directory)) return [];
    const files = readdirSync(directory)
      .filter((name) => name.endsWith('.sql'))
      .map((name) => ({ name, sql: readFileSync(join(directory, name), 'utf8') }));
    return migrationFaults(files).map(({ name, message }) =>
      violation(`migrations/${name}`, 1, 'migration-numbers', message),
    );
  },
};
