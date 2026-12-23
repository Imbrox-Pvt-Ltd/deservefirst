/**
 * Web · tests/run-child.test.mjs
 * The admin's two processes stop together, whichever is stopped and however.
 * Layer: test.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test } from 'node:test';

const RUNNER = new URL('../run-child.mjs', import.meta.url).href;

/** Stands in for the server: says its number, stays until told, and may be deaf. */
const child = (deaf) =>
  `${deaf ? "process.on('SIGTERM', () => {});" : ''}console.log(process.pid); setInterval(() => {}, 1000);`;

async function start({ deaf = false } = {}) {
  const parent = spawn(
    process.execPath,
    [
      '--input-type=module',
      '-e',
      `import { runChild } from ${JSON.stringify(RUNNER)};
       runChild(process.execPath, ['-e', ${JSON.stringify(child(deaf))}], { env: process.env, graceMs: 300 });`,
    ],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  const [line] = await once(parent.stdout, 'data');
  return { parent, server: Number(String(line).trim()), ended: once(parent, 'exit') };
}

const alive = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
async function gone(pid) {
  for (let tries = 0; tries < 100 && alive(pid); tries += 1) await new Promise((r) => setTimeout(r, 50));
  return !alive(pid);
}

for (const signal of ['SIGTERM', 'SIGINT']) {
  test(`${signal} stops both, and is not a failure`, { timeout: 20_000 }, async () => {
    const { parent, server, ended } = await start();
    parent.kill(signal);
    assert.deepEqual(await ended, [0, null]);
    assert.ok(await gone(server));
  });
}

test('a server that will not stop is ended', { timeout: 20_000 }, async () => {
  const { parent, server, ended } = await start({ deaf: true });
  parent.kill('SIGTERM');
  await ended;
  assert.ok(await gone(server));
});

test('the server ending by itself ends the other, as a failure', { timeout: 20_000 }, async () => {
  const { server, ended } = await start();
  process.kill(server, 'SIGKILL');
  assert.equal((await ended)[0], 1);
});

test('killing the one a supervisor sees ends the server too', { timeout: 20_000 }, async () => {
  const { parent, server } = await start();
  parent.kill('SIGKILL');
  assert.ok(await gone(server));
});
