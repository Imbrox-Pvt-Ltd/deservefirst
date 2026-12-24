/**
 * Platform CLI · tests/theme-check.test.mjs
 * The check of a theme's folder names a file that cannot be read, and does not
 * say that nothing will break.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';

import { checkTheme } from '../src/theme.mjs';

const ROOT = join(import.meta.dirname, '../../..');
const own = (text) => text;
const colours = { red: own, green: own, yellow: own, dim: own, bold: own };
const folder = mkdtempSync(join(tmpdir(), 'theme-check-'));
after(() => rmSync(folder, { recursive: true }));

async function check() {
  const said = [];
  const log = console.log;
  console.log = (...words) => void said.push(words.join(' '));
  try {
    return { result: await checkTheme(ROOT, folder, colours), text: said.join('\n') };
  } finally {
    console.log = log;
  }
}

test('a file with a syntax error is named with its line, and counts as an error', async () => {
  cpSync(join(ROOT, 'tools/platform-cli/seed-theme'), folder, { recursive: true });
  const before = await check();
  assert.equal(before.result.errors, 0, before.text);
  writeFileSync(join(folder, 'snippets/broken.liquid'), '<p>One</p>\n{% if x %}\n');
  const { result, text } = await check();
  assert.equal(result.errors, 1);
  assert.match(text, /snippets\/broken\.liquid:2 {2}\{% if x %\} is never closed/);
  assert.doesNotMatch(text, /Nothing here will break/);
});
