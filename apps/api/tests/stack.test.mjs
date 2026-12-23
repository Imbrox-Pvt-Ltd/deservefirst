/**
 * apps/api · tests/stack.test.mjs
 * The contract the writing suites share: they are TOLD which stack to touch,
 * and an unset variable is a skip (**B82-011**, **B82-017**).
 *
 * These used to default to `:5100` and to `deservefirst_db`. A default is a
 * guess, and a guess writes into whichever stack happens to answer. This file
 * pins the refusal: unset means the helpers return null, the suites skip, and
 * a default cannot land again without a test failing by name.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, test } from 'node:test';

import {
  ROOT,
  apiBaseUrl,
  schemaNameFor,
  skipNote,
  storeOrigin,
  worktreeDatabase,
} from './stack.mjs';

const WRITING_SUITES = [
  {
    file: 'apps/api/tests/auth-journey.e2e.test.mjs',
    unset: ['API_TEST_URL'],
    helper: 'apiBaseUrl',
    note: 'API_TEST_URL',
  },
  {
    file: 'apps/api/tests/app-suspension.e2e.test.mjs',
    unset: ['API_TEST_URL'],
    helper: 'apiBaseUrl',
    note: 'API_TEST_URL',
  },
  {
    file: 'apps/api/tests/storefront-purchase.e2e.test.mjs',
    unset: ['DF_STORE_ORIGIN'],
    helper: 'storeOrigin',
    note: 'DF_STORE_ORIGIN',
  },
  {
    file: 'apps/api/tests/seed-cart.e2e.test.mjs',
    unset: ['DF_STORE_ORIGIN'],
    helper: 'storeOrigin',
    note: 'DF_STORE_ORIGIN',
  },
  {
    file: 'apps/api/tests/seed-collections.e2e.test.mjs',
    unset: ['DF_STORE_ORIGIN'],
    helper: 'storeOrigin',
    note: 'DF_STORE_ORIGIN',
  },
  {
    file: 'apps/api/tests/mysql-integration.test.mjs',
    unset: ['DATABASE_URL', 'DF_TEST_DATABASE_URL'],
    helper: 'worktreeDatabase',
    note: 'DATABASE_URL',
  },
  {
    file: 'apps/api/tests/identity-isolation.e2e.test.mjs',
    unset: ['DATABASE_URL', 'DF_TEST_DATABASE_URL'],
    helper: 'worktreeDatabase',
    note: 'DATABASE_URL',
  },
];

const ENV_KEYS = [
  'API_TEST_URL',
  'DATABASE_URL',
  'DF_TEST_DATABASE_URL',
  'DF_STORE_ORIGIN',
];

const saved = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));

afterEach(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

function unset(...keys) {
  for (const key of keys) delete process.env[key];
}

function withoutComments(text) {
  return text
    .replace(/\/\*[\s\S]*?\*\//g, (block) => block.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
}

function envWithout(keys) {
  const env = { ...process.env };
  for (const key of keys) delete env[key];
  /**
   * A child `node --test` inherits this runner's context and then writes
   * nothing, which looks like a suite that neither skipped nor ran. The
   * child has to be a run of its own.
   */
  for (const key of Object.keys(env)) {
    if (key.startsWith('NODE_TEST')) delete env[key];
  }
  return env;
}

describe('stack helpers refuse to guess', () => {
  test('API_TEST_URL unset or blank is no stack', () => {
    unset('API_TEST_URL');
    assert.equal(apiBaseUrl(), null);

    process.env.API_TEST_URL = '   ';
    assert.equal(apiBaseUrl(), null);
  });

  test('API_TEST_URL names a stack only when it is set', () => {
    process.env.API_TEST_URL = '  http://127.0.0.1:5750  ';
    assert.equal(apiBaseUrl(), 'http://127.0.0.1:5750');
  });

  test('DF_STORE_ORIGIN unset or blank is no storefront', () => {
    unset('DF_STORE_ORIGIN');
    assert.equal(storeOrigin(), null);

    process.env.DF_STORE_ORIGIN = '';
    assert.equal(storeOrigin(), null);
  });

  test('DATABASE_URL unset is no database, and does not invent one', async () => {
    unset('DATABASE_URL', 'DF_TEST_DATABASE_URL');
    assert.equal(await worktreeDatabase(), null);
  });

  test('the worktree schema is never the shared name alone', () => {
    const schema = schemaNameFor('mysql://root:root@127.0.0.1:3306/deservefirst_growth');
    assert.match(schema, /^deservefirst_growth_t[0-9a-f]{8}$/);
    assert.notEqual(schema, 'deservefirst_growth');
    assert.notEqual(schema, 'deservefirst_db');
  });

  test('the skip note names the variable that would enable the suite', () => {
    assert.match(skipNote('running API', 'API_TEST_URL'), /API_TEST_URL/);
    assert.match(skipNote('database', 'DATABASE_URL'), /DATABASE_URL/);
  });
});

describe('writing suites skip when their variable is unset', () => {
  for (const suite of WRITING_SUITES) {
    test(`${suite.file} reads ${suite.helper} and carries no default`, () => {
      const source = readFileSync(join(ROOT, suite.file), 'utf8');
      const code = withoutComments(source);

      assert.match(
        source,
        /from '\.\/stack\.mjs'/,
        `${suite.file} must ask stack.mjs which stack it may touch`,
      );
      assert.match(
        code,
        new RegExp(`\\b${suite.helper}\\(`),
        `${suite.file} must call ${suite.helper}()`,
      );
      assert.doesNotMatch(
        code,
        /\?\?\s*['"]https?:\/\//,
        `${suite.file} still defaults an HTTP origin`,
      );
      assert.doesNotMatch(
        code,
        /\?\?\s*['"]mysql:\/\//,
        `${suite.file} still defaults a database URL`,
      );
      assert.doesNotMatch(
        code,
        /127\.0\.0\.1:5100|localhost:5100|demo\.localhost:5100/,
        `${suite.file} still names the old default port`,
      );
      assert.doesNotMatch(
        code,
        /deservefirst_db/,
        `${suite.file} still names the shared database`,
      );
    });

    test(`${suite.file} skips cleanly when ${suite.note} is unset`, () => {
      const result = spawnSync(
        process.execPath,
        ['--experimental-strip-types', '--no-warnings', '--test', suite.file],
        {
          cwd: ROOT,
          encoding: 'utf8',
          env: envWithout(suite.unset),
        },
      );

      const output = `${result.stdout}\n${result.stderr}`;
      assert.equal(result.status, 0, output);
      assert.match(output, /# fail 0/, output);
      assert.match(output, /# skipped [1-9]/, output);
      assert.match(output, new RegExp(suite.note), output);
      assert.doesNotMatch(output, /fetch failed/, output);
    });
  }
});
