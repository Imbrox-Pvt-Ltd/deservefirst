/**
 * Storefront · application/theme-checks.ts
 * Checking a stranger's theme somewhere it can be stopped.
 *
 * Installing one reads every template with regular expressions, and publishing
 * one renders it. Both run a stranger's text through our code, so both can be
 * made to run for minutes, exactly like showing a page can. Null means there is
 * nowhere else to do it: a command line or a test checks where it is.
 * Layer: application (port).
 */

import type { PackagedFile, PreflightResult, TemplateFinding } from '../domain';

export interface ThemeChecks {
  install(files: readonly PackagedFile[]): Promise<readonly TemplateFinding[]> | null;
  publish(
    theme: { readonly id: string; readonly versionRef: string },
    files: readonly { path: string; contents: string }[],
  ): Promise<PreflightResult> | null;
}
