/**
 * Storefront · infrastructure/threaded-theme-checks.ts
 * The theme checks, asked of the threads pages are rendered on.
 * Layer: infrastructure.
 */

import { requireStoreContext } from '../../core';
import type { RenderOutcome, ThemeCheckJob } from '../api/render-isolation';
import { ThemeInstallError, type ThemeChecks } from '../application';
import type { PreflightResult, TemplateFinding } from '../domain';
import type { RenderPool } from './render-pool';

/** What an install check answers: its findings, or why the theme is refused. */
export type InstallVerdict =
  | { readonly findings: readonly TemplateFinding[] }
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
    job: Omit<ThemeCheckJob, 'storeId' | 'limitMs'>,
  ): Promise<Exclude<RenderOutcome<T>, { kind: 'busy' }>> | null => {
    const storeId = String(requireStoreContext('storefront.theme-check').storeId);
    const asked = pool.ask<T>({ ...job, storeId, limitMs: CHECK_LIMIT_MS });
    return (
      asked?.then((outcome) => {
        if (outcome.kind !== 'busy') return outcome;
        throw Object.assign(new Error('The theme could not be checked just now. Try again in a moment.'), {
          status: 503,
          code: 'unreachable',
        });
      }) ?? null
    );
  };

  return {
    install: (files) =>
      ask<InstallVerdict>({
        kind: 'install-check',
        path: 'theme',
        // Only text is read. An image's name matters and its bytes do not.
        files: files.map((file) => ({
          path: file.path,
          contents: typeof file.contents === 'string' ? file.contents : '',
        })),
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
        return outcome.response.findings;
      }) ?? null,

    publish: (theme, files) =>
      ask<PreflightResult>({ kind: 'publish-check', path: 'theme', theme, files })?.then((outcome) =>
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
