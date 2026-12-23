/**
 * Web · run-child.mjs
 * Runs one program so that it and this process live and die together.
 *
 * A supervisor watches and stops the process it started, which is this one.
 * Stopping only this one used to leave the server running and holding its port,
 * so the next start failed. Now a stop is passed on and waited for, the server
 * ending by itself ends this, and this being killed outright ends the server,
 * which notices the closed channel (`stop-with-parent.cjs`).
 * Layer: web.
 */

import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/** What an upload in progress is given to finish. A supervisor waits ninety seconds. */
const GRACE_MS = 20_000;
const HERE = fileURLToPath(new URL('.', import.meta.url));

export function runChild(command, args, { env, graceMs = GRACE_MS, ...options }) {
  const child = spawn(command, args, {
    ...options,
    stdio: ['inherit', 'inherit', 'inherit', 'ipc'],
    env: {
      ...env,
      DF_STARTED_BY: String(process.pid),
      NODE_OPTIONS: [env.NODE_OPTIONS, `--require=${JSON.stringify(join(HERE, 'stop-with-parent.cjs'))}`]
        .filter(Boolean)
        .join(' '),
    },
  });

  let stopping = false;
  for (const signal of ['SIGTERM', 'SIGINT', 'SIGHUP']) {
    process.on(signal, () => {
      child.kill(signal);
      if (stopping) return;
      stopping = true;
      setTimeout(() => child.kill('SIGKILL'), graceMs).unref();
    });
  }
  child.on('error', (error) => {
    console.error(error);
    process.exit(1);
  });
  // Ending unasked is a failure whatever code it gives: a supervisor should start it again.
  child.on('exit', (code) => process.exit(stopping ? 0 : code || 1));
  return child;
}
