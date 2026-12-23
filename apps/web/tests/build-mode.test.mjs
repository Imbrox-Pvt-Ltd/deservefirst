/**
 * Web · tests/build-mode.test.mjs
 * The admin is built for production whatever the shell exports.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

test('a shell that exports NODE_ENV=development still gets a production build', (t) => {
  const app = mkdtempSync(join(tmpdir(), 'df-build-'));
  t.after(() => rmSync(app, { recursive: true, force: true }));
  const bin = join(app, 'node_modules/next/dist/bin');
  mkdirSync(bin, { recursive: true });
  writeFileSync(join(bin, 'next'), 'console.log(process.env.NODE_ENV, process.argv[2], process.env.KEPT)');
  copyFileSync(new URL('../build.mjs', import.meta.url), join(app, 'build.mjs'));

  const said = execFileSync(process.execPath, [join(app, 'build.mjs')], {
    env: { ...process.env, NODE_ENV: 'development', KEPT: 'yes' },
    encoding: 'utf8',
  });
  assert.equal(said.trim(), 'production build yes');
});
