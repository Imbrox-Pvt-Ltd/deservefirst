/**
 * Tooling · unawaited/tests/unawaited.test.mjs
 * Nothing in the content module drops a promise, and a check of what an entry
 * holds is always waited for before the entry is saved.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import ts from 'typescript';

import { apiProgram, unawaitedIn } from '../src/unawaited.mjs';

const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)));

test('it knows a forgotten await from a promise somebody waits for', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'unawaited-'));
  t.after(() => rmSync(folder, { recursive: true }));
  const file = join(folder, 'a.ts');
  writeFileSync(file, `
    async function check(v: Record<string, unknown>) { return v; }
    export async function bad(v: Record<string, unknown>) {
      check(v);
      const a = { ...check(v) };
      const b = check(v);
      return [a, b];
    }
    export async function good(v: Record<string, unknown>) {
      await check(v);
      const a = { ...(await check(v)) };
      void check(v);
      return v ? check(v) : a;
    }
    export const later = (v: Record<string, unknown>) => check(v);
  `);
  const program = ts.createProgram([file], { target: ts.ScriptTarget.ES2022, strict: true, noEmit: true });
  const found = unawaitedIn(program, { root: folder, inFolder: (name) => name === 'a.ts', always: ['check'] });
  assert.deepEqual([...new Set(found.map((line) => line.split(' ')[0]))], ['a.ts:4', 'a.ts:5', 'a.ts:6', 'a.ts:12']);
});

test('the content module waits for every promise, and for every check of an entry', () => {
  const found = unawaitedIn(apiProgram(root), {
    root,
    inFolder: (file) => file.startsWith('apps/api/src/') && !file.includes('node_modules'),
    always: ['checkedEntryValues'],
  });
  const here = found.filter((line) => line.startsWith('apps/api/src/modules/content/') || / not awaited: /.test(line) || / spread: /.test(line));
  assert.deepEqual(here, []);
});
