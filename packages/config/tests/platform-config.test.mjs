/**
 * Config · tests/platform-config.test.mjs
 * What the process may assume about where it is running.
 * Layer: config (tests).
 */

import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { listenHost, platformEnv } from '../dist/index.js';

test('an environment nobody defined is refused, not treated as development', () => {
  for (const unset of [undefined, '', ' ']) assert.equal(platformEnv(unset), 'production');
  assert.equal(platformEnv('development'), 'development');
  assert.equal(platformEnv('production'), 'production');
  for (const value of ['prod', 'staging', 'Production']) assert.throws(() => platformEnv(value), /NODE_ENV/);
});

test('it listens on this machine unless a production process is told otherwise', () => {
  assert.equal(listenHost({}), '127.0.0.1');
  assert.equal(listenHost({ HOST: '  ' }), '127.0.0.1');
  assert.equal(listenHost({ HOST: '::1' }), '::1');
  assert.equal(listenHost({ HOST: '0.0.0.0', NODE_ENV: 'production' }), '0.0.0.0');
  for (const HOST of ['0.0.0.0', '::', '192.168.1.4']) assert.throws(() => listenHost({ HOST, NODE_ENV: 'development' }), /not production/);
});
