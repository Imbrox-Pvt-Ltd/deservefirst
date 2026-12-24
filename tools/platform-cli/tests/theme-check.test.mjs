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

test('an unknown filter, an unknown tag and a missing snippet count as errors, each with its line', async () => {
  const broken = join(folder, 'snippets/broken.liquid');
  for (const [source, reason] of [
    ['{{ x | sparkle }}', 'undefined filter "sparkle"'],
    ['{% twinkle %}', 'unknown tag "twinkle"'],
    ["{% render 'not-there' %}", 'snippets/not-there.liquid is missing'],
  ]) {
    writeFileSync(broken, `<p>One</p>\n${source}\n`);
    const { result, text } = await check();
    assert.equal(result.errors, 1, text);
    assert.ok(text.includes(`snippets/broken.liquid:2  ${reason}`), text);
    assert.doesNotMatch(text, /Nothing here will break|This theme will run/);
  }
  rmSync(broken);
  const { result, text } = await check();
  assert.equal(result.errors, 0);
  assert.match(text, /Nothing here will break/);
});

test('a theme with comments in its JSON is read, and another mistake is counted from the top of the file', async () => {
  rmSync(join(folder, 'snippets/broken.liquid'), { force: true });
  const comment = '/*\n * Written by an editor.\n */\n';
  writeFileSync(join(folder, 'templates/commented.json'), `${comment}{ "sections": {}, "order": [], }`);
  assert.equal((await check()).result.errors, 0);
  writeFileSync(join(folder, 'templates/commented.json'), `${comment}{\n  "sections": {}\n  "order": []\n}`);
  const { result, text } = await check();
  assert.equal(result.errors, 1);
  assert.match(text, /templates\/commented\.json:6 /);
});
