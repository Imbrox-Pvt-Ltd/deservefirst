/**
 * Storefront · tests/theme-archive.test.mjs
 * An archive that arrives in pieces is one archive, and is given up on in time.
 * Layer: tests.
 */

import test from 'node:test';
import assert from 'node:assert/strict';

import { installThemeArchive, THEME_ARCHIVE_LIMIT_BYTES } from '../../../dist/storefront/api/theme-archive.js';
import { ThemeInstallError } from '../../../dist/storefront/application/index.js';

test('a stream is put together before it is read', async () => {
  const seen = [];
  const installer = { installTheme: async (...call) => { seen.push(call); return { themeId: 'thm_1' }; } };
  async function* pieces() { yield Buffer.from('PK'); yield Buffer.from('rest'); }
  assert.equal((await installThemeArchive(installer, 'sto_1', pieces(), 'Mine')).themeId, 'thm_1');
  assert.deepEqual(seen, [['sto_1', Buffer.from('PKrest'), 'Mine']]);
});

test('a stream that is too long is not read to its end', async () => {
  let sent = 0;
  async function* endless() { for (;;) { sent += 1 << 20; yield Buffer.alloc(1 << 20); } }
  const installer = { installTheme: () => assert.fail('it reached the installer') };
  await assert.rejects(installThemeArchive(installer, 'sto_1', endless()), { status: 422, code: 'archive_too_large' });
  assert.ok(sent <= THEME_ARCHIVE_LIMIT_BYTES);
  await assert.rejects(installThemeArchive(installer, 'sto_1', Buffer.alloc(0)), { status: 422, code: 'validation_failed' });
});

test('every problem of a refused theme is told', async () => {
  const problems = [{ path: 'layout/theme.liquid' }];
  const installer = { installTheme: async () => { throw new ThemeInstallError('invalid', 'No.', problems); } };
  await assert.rejects(installThemeArchive(installer, 'sto_1', Buffer.from('PK')), { status: 422, problems });
});
