/**
 * Storefront · application/render-limit-page.ts
 * The page shown when a theme used more than one page may.
 *
 * Made without the theme, because the theme is what failed, and without a
 * request for anything else. A visitor is told to try again. Whoever holds a
 * preview link is told which file to look at: they are the ones who can fix it.
 * Layer: application.
 */

import type { RenderProblem } from '../domain';
import { escapeHtml } from '../engine';
import { shopperMessage } from './shopper-messages';

export function renderLimitPage(options: {
  readonly locale: string;
  /** Set for a preview only. */
  readonly problem?: RenderProblem | null;
}): string {
  const { locale, problem } = options;
  const t = (key: string, values: Readonly<Record<string, string | number>> = {}) =>
    escapeHtml(shopperMessage(locale, key, values));
  const lang = escapeHtml((locale === '' ? 'en' : locale).toLowerCase());

  const detail = problem
    ? `<p>${t(`store.limit.${problem.reason}`, { template: problem.template })}</p>` +
      (problem.where ? `<p><code>${escapeHtml(problem.where)}</code></p>` : '')
    : `<p>${t('store.limit.body')}</p>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${t('store.limit.heading')}</title>
<style>
  :root { color-scheme: light dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; padding: 24px;
    box-sizing: border-box; font: 16px/1.6 ui-sans-serif, system-ui, sans-serif; }
  main { max-width: 32rem; text-align: center; }
  h1 { font-size: 1.5rem; line-height: 1.3; margin: 0 0 0.75rem; }
  code { word-break: break-word; }
</style>
</head>
<body>
<main>
  <h1>${t(problem ? 'store.limit.previewHeading' : 'store.limit.heading')}</h1>
  ${detail}
</main>
</body>
</html>
`;
}
