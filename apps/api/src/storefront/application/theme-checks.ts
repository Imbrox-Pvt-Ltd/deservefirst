/**
 * Storefront · application/theme-checks.ts
 * Checking a stranger's theme somewhere it can be stopped.
 *
 * Installing one unpacks an archive and reads every template with regular
 * expressions, and publishing one renders it. Both run a stranger's text through our code, so both can be
 * made to run for minutes, exactly like showing a page can. Null means there is
 * nowhere else to do it: a command line or a test checks where it is.
 * Layer: application (port).
 */

import type { PreflightResult } from '../domain';
import type { ReadTheme } from './theme-install';

export interface ThemeChecks {
  /** Reads an archive, or refuses it with a `ThemeInstallError`. */
  install(archive: Buffer): Promise<ReadTheme> | null;
  publish(
    theme: { readonly id: string; readonly versionRef: string },
    files: readonly { path: string; contents: string }[],
    /** Whether every file is read as well, for a theme that is about to go live. */
    whole: boolean,
  ): Promise<PreflightResult> | null;
}
