/**
 * Web · start.mjs
 * Starts the admin on the port the repository's own `.env` says.
 *
 * Next reads `.env` for the environment it hands to the app, but the port is a
 * COMMAND-LINE flag decided before any of that is loaded — so `next start`
 * cannot be told where to listen by a variable in a file. Hardcoding it in
 * `package.json` is what this replaces: the port then lives in two places, and
 * the one people edit is not the one that takes effect.
 *
 * Reads the root `.env` rather than `apps/web/.env` so a single file decides
 * where both surfaces listen. `API_URL` is passed through for the same reason —
 * the admin runs in a browser on one port and calls the API on another, and a
 * mismatch there is a login form reporting "could not sign in" for a server
 * that is running perfectly.
 *
 * A real environment variable always wins over the file, so a host that sets
 * `PORT` is obeyed without editing anything.
 * Layer: web.
 */

import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const rootEnv = join(here, '..', '..', '.env');

/** The repository's `.env`, parsed loosely — it is ours, not arbitrary input. */
function fileEnv() {
  const values = {};
  let text = '';
  try {
    text = readFileSync(rootEnv, 'utf8');
  } catch {
    // No file is fine: the defaults below still start a working admin.
    return values;
  }

  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (trimmed === '' || trimmed.startsWith('#')) continue;
    const at = trimmed.indexOf('=');
    if (at === -1) continue;
    values[trimmed.slice(0, at).trim()] = trimmed.slice(at + 1).trim();
  }
  return values;
}

const file = fileEnv();

// Order matters: a real environment variable beats the file, and the file beats
// the default. Anything else makes a deployed host impossible to override.
const port = process.env.WEB_PORT ?? process.env.PORT ?? file.WEB_PORT ?? '5200';
const apiUrl =
  process.env.API_URL ??
  file.API_URL ??
  `http://127.0.0.1:${process.env.API_PORT ?? file.API_PORT ?? '5100'}`;

const mode = process.argv[2] === 'dev' ? 'dev' : 'start';

const child = spawn(
  process.execPath,
  [join(here, 'node_modules', 'next', 'dist', 'bin', 'next'), mode, '--port', String(port)],
  {
    cwd: here,
    stdio: 'inherit',
    env: { ...process.env, API_URL: apiUrl, PORT: String(port) },
  },
);

child.on('exit', (code) => process.exit(code ?? 0));
