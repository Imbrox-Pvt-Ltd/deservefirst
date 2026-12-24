/**
 * Storefront · application/theme-syntax.ts
 * Every file of a theme read once, for what can never be shown.
 *
 * A section with a mistake in it leaves nothing on the page: no message to a
 * visitor and, before this, none to the merchant. So each file is given to the
 * same parser that renders it, whether a page uses it today or not.
 * Layer: application.
 */

import { jsonProblem, type ThemeProblem } from '../domain/theme-problem';
import { createThemeEngine, defaultContext } from '../engine';

interface TextFile {
  readonly path: string;
  readonly contents: string;
}

/** What a page is made from. An asset is sent as it is, and may be written for another language. */
export const isRead = (path: string): boolean =>
  /\.liquid$/.test(path) ? !path.startsWith('assets/') : /^(templates|sections|config|locales)\/.*\.json$/.test(path);

export function themeProblems(
  files: Iterable<TextFile>,
  entering: (path: string) => void = () => {},
): readonly ThemeProblem[] {
  const engine = createThemeEngine(defaultContext());
  const found: ThemeProblem[] = [];
  for (const { path, contents } of files) {
    if (!isRead(path)) continue;
    entering(path);
    const problem = path.endsWith('.json') ? jsonProblem(path, contents) : engine.problemIn(path, contents);
    if (problem) found.push(problem);
  }
  return found;
}
