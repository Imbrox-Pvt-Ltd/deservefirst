/**
 * Web · build.mjs
 * Builds the admin, dropping Next's build cache when the design system has
 * moved under it.
 *
 * `optimizePackageImports` (see next.config.ts) rewrites barrel imports from
 * @deservefirst/ui into direct ones, using a map of that barrel's exports that
 * Next caches in `.next/cache`. The cache is keyed on the app's own sources,
 * not on a workspace package built separately — so adding an export to
 * @deservefirst/ui and rebuilding leaves the map without an entry for it.
 *
 * The failure that causes is the reason this file exists rather than a comment.
 * A missing entry does not error: the import resolves to `undefined`, React is
 * handed `undefined` as a component, and the screen dies at RUNTIME with a
 * minified error #130. It cannot be reproduced in `next dev`, which resolves
 * the barrel afresh, and it does not appear in server-rendered HTML for a
 * client-rendered screen — so the build is green, the server is quiet, and the
 * page is blank. That is how it reached a browser once already.
 *
 * So: if the design system's build output has CHANGED, the cache is wrong about
 * it, and we throw the cache away rather than reason about which parts of it
 * survived. Everything else keeps its incremental build.
 *
 * Changed by content, not by timestamp. `pnpm -r build` rebuilds packages/ui
 * before this app every time, and tsc rewrites every file whether or not it
 * differs — so a timestamp comparison would clear the cache on every full
 * build and quietly turn every build cold.
 * Layer: web.
 */

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const cacheDir = join(here, '.next', 'cache');
const uiDist = join(here, '..', '..', 'packages', 'ui', 'dist');

/**
 * Where the last known design-system hash is kept.
 *
 * Not in `.next/`: `next build` empties that directory apart from `cache/` on
 * every run, so a stamp there is gone before it is ever read back and the guard
 * silently never fires. Not in `.next/cache/` either, since that is the thing
 * being deleted. `node_modules/.cache` survives both.
 */
const stampDir = join(here, 'node_modules', '.cache');
const stampFile = join(stampDir, 'deservefirst-ui-hash');

/**
 * A content hash of the design system's build output.
 *
 * File NAMES are hashed alongside contents: an export that moves to a new file
 * without changing a byte still changes what the barrel resolves to. Only the
 * emitted JS matters — `.d.ts` and source maps cannot change what a bundler
 * resolves at runtime, and including them would clear the cache over comments.
 */
function hashOf(dir) {
  const hash = createHash('sha256');
  const files = [];

  const walk = (current) => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name.endsWith('.js')) files.push(path);
    }
  };
  walk(dir);

  if (files.length === 0) return '';

  // Sorted, because readdir order is the filesystem's business and a build must
  // not depend on it.
  for (const path of files.sort()) {
    hash.update(relative(dir, path).split(sep).join('/'));
    try {
      hash.update(readFileSync(path));
    } catch {
      // Vanished mid-walk. Not worth failing a build over.
    }
  }
  return hash.digest('hex');
}

const uiHash = hashOf(uiDist);
const previous = existsSync(stampFile) ? readFileSync(stampFile, 'utf8').trim() : '';

// An absent cache is already the safe state, and an unreadable design system
// (`uiHash === ''`) tells us nothing — neither is a reason to clear anything.
if (uiHash !== '' && previous !== '' && uiHash !== previous && existsSync(cacheDir)) {
  console.log('[build] @deservefirst/ui changed — clearing the Next cache.');
  rmSync(cacheDir, { recursive: true, force: true });
}

if (uiHash !== '') {
  mkdirSync(stampDir, { recursive: true });
  writeFileSync(stampFile, `${uiHash}\n`);
}

const child = spawn(
  process.execPath,
  [join(here, 'node_modules', 'next', 'dist', 'bin', 'next'), 'build'],
  /*
   * Always production. Developers export NODE_ENV=development for the servers
   * they run, and `next build` under it fails on its own error pages with a
   * message about something else.
   */
  { cwd: here, stdio: 'inherit', env: { ...process.env, NODE_ENV: 'production' } },
);

child.on('exit', (code) => process.exit(code ?? 0));
