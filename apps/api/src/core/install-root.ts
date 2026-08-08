/**
 * Core · install-root.ts
 * Where this install lives on disk, independently of where it was started.
 *
 * Every configurable path in the platform is relative by default — `theme`,
 * `.data/files` — and a relative path is resolved against the working
 * directory. That makes the location of a merchant's data depend on how
 * somebody launched the process: `node dist/main.js` from the repository root
 * and `pnpm --filter @deservefirst/api start` (which runs in `apps/api`)
 * disagree about where everything is.
 *
 * The failures are quiet, which is what makes this worth a module of its own.
 * Uploaded files kept their rows and their URLs and served 404s, so the media
 * library showed a grid of broken images. The theme root missed by the same
 * directory and every storefront answered "This theme is incomplete" — which
 * also made six cart tests skip themselves rather than fail, so CI stayed
 * green while the storefront was down.
 * Layer: core.
 */

import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join } from 'node:path';

/**
 * The workspace marker.
 *
 * Walked up to rather than counted to with `..` segments, so moving the file
 * that asks does not silently move everyone's data.
 */
const MARKER = 'pnpm-workspace.yaml';

export function installRoot(from: string = __dirname): string {
  let dir = from;
  for (let up = 0; up < 12; up++) {
    if (existsSync(join(dir, MARKER))) return dir;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  /**
   * No marker: an installed copy rather than this repository.
   *
   * The working directory is the only thing left to anchor to — which is the
   * old behaviour, and the right answer when there is nothing better.
   */
  return process.cwd();
}

/**
 * A configured path, anchored.
 *
 * An absolute value is returned untouched: somebody who wrote `/mnt/files`
 * meant `/mnt/files`, and second-guessing that would break the one case that
 * was already unambiguous.
 */
export function resolveFromInstall(configured: string, from: string = __dirname): string {
  return isAbsolute(configured) ? configured : join(installRoot(from), configured);
}
