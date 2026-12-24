/**
 * Storefront · infrastructure/threaded-theme-checks.ts
 * The theme checks, asked of the threads pages are rendered on.
 * Layer: infrastructure.
 */

import { requireStoreContext } from '../../core';
import type { RenderOutcome, ThemeCheckJob } from '../api/render-isolation';
import { ThemeInstallError, type ReadTheme, type ThemeChecks } from '../application';
import type { PreflightResult } from '../domain';
import type { RenderPool } from './render-pool';

/**
 * A theme's files as one block of bytes, which changes threads without being
 * copied. Handing over a hundred megabytes of text would hold up both.
 */
export interface PackedTheme extends Omit<ReadTheme, 'files'> {
  readonly paths: readonly string[];
  readonly lengths: readonly number[];
  readonly bytes: ArrayBuffer;
}

export function packTheme({ files, ...rest }: ReadTheme): PackedTheme {
  const lengths = files.map((file) => Buffer.byteLength(file.contents));
  const bytes = new ArrayBuffer(lengths.reduce((sum, length) => sum + length, 0));
  const into = Buffer.from(bytes);
  let at = 0;
  for (const [index, { contents }] of files.entries()) {
    if (typeof contents === 'string') into.write(contents, at, 'utf8');
    else contents.copy(into, at);
    at += lengths[index] as number;
  }
  return { ...rest, paths: files.map((file) => file.path), lengths, bytes };
}

export function unpackTheme({ paths, lengths, bytes, ...rest }: PackedTheme): ReadTheme {
  let at = 0;
  const files = paths.map((path, index) => {
    const length = lengths[index] as number;
    const contents = Buffer.from(bytes, at, length);
    at += length;
    return { path, contents };
  });
  return { ...rest, files };
}

/** What reading an archive answers: the theme, or why it is refused. */
export type InstallVerdict =
  | { readonly theme: PackedTheme }
  | {
      readonly refused: {
        readonly code: ThemeInstallError['code'];
        readonly message: string;
        readonly problems: ThemeInstallError['problems'];
      };
    };

/** A whole theme is read or rendered, so it is given longer than one page is. */
const CHECK_LIMIT_MS = 10_000;

const STOPPED = 'took too long or used too much memory, and was stopped.';

export function threadedThemeChecks(pool: RenderPool): ThemeChecks {
  const ask = <T>(
    job: ThemeCheckJob extends infer Job
      ? Job extends ThemeCheckJob
        ? Omit<Job, 'storeId' | 'limitMs'>
        : never
      : never,
  ): Promise<Exclude<RenderOutcome<T>, { kind: 'busy' }>> | null => {
    const storeId = String(requireStoreContext('storefront.theme-check').storeId);
    const asked = pool.ask<T>({ ...job, storeId, limitMs: CHECK_LIMIT_MS } as ThemeCheckJob);
    return (
      asked?.then((outcome) => {
        if (outcome.kind !== 'busy') return outcome;
        throw Object.assign(new Error('The theme could not be checked just now. Try again in a moment.'), {
          status: 503,
          code: 'unreachable',
          reason: 'themes.error.busy',
        });
      }) ?? null
    );
  };

  return {
    install: (archive) =>
      ask<InstallVerdict>({
        kind: 'install-check',
        path: 'the archive',
        archive,
      })?.then((outcome) => {
        if (outcome.kind === 'limited') {
          throw new ThemeInstallError(
            'will-not-run',
            `This theme can’t be installed: checking ${outcome.template} ${STOPPED}`,
            [{ path: outcome.template, reason: `Checking it ${STOPPED}`, suggestion: '' }],
          );
        }
        if ('refused' in outcome.response) {
          const { code, message, problems } = outcome.response.refused;
          throw new ThemeInstallError(code, message, problems);
        }
        return unpackTheme(outcome.response.theme);
      }) ?? null,

    publish: (theme, files, whole) =>
      ask<PreflightResult>({ kind: 'publish-check', path: 'theme', theme, files, whole })?.then((outcome) =>
        outcome.kind === 'done'
          ? outcome.response
          : {
              ok: false,
              failures: [{ template: outcome.template, reason: `Rendering it ${STOPPED}` }],
              warnings: [],
              checked: [],
            },
      ) ?? null,
  };
}
