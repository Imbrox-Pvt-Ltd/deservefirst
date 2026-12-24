/**
 * Storefront · domain/theme-problem.ts
 * What is wrong in one file of a theme: where it is, and why it cannot be shown.
 *
 * The parser says this in English and in one line, with the place at its end.
 * It is read here once, so that an upload, a publish and the editor all name
 * the same file and line, each in the language of whoever reads it.
 * Layer: domain (pure).
 */

import { ThemeJsonError, readThemeJson } from './theme-json';

export interface ThemeProblem {
  readonly file: string;
  readonly line: number | null;
  /** `syntax` can never be shown. `unsupported` names a filter or a tag this platform does not have. */
  readonly kind: 'syntax' | 'unsupported' | 'other';
  /** In English, for a developer's tools and logs. */
  readonly reason: string;
  /** A catalogue key and what fills it in, for everybody else. */
  readonly key: string;
  readonly params: Readonly<Record<string, string>>;
}

const LONGEST_QUOTE = 80;
const quoted = (text: string): string => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > LONGEST_QUOTE ? `${line.slice(0, LONGEST_QUOTE)}…` : line;
};

/** Tags that only mean something after the one they belong to. */
const CLOSES = /^(end\w+|else|elsif|when)$/;

type Said = Pick<ThemeProblem, 'kind' | 'reason' | 'key' | 'params'>;

const sayingMissing = (file: string): Said => ({
  kind: 'other',
  reason: `${file} is missing`,
  key: 'themes.problem.missingFile',
  params: { file },
});

/** A file that another one asks for, and that the theme does not have. */
export const missingFile = (missing: string, file: string, line: number): ThemeProblem => ({
  file,
  line,
  ...sayingMissing(quoted(missing)),
});

function sayingOf(message: string, unreadable: boolean): Said {
  const unknownTag = /^tag "([^"]*)" not found/.exec(message)?.[1];
  if (unknownTag !== undefined) {
    const tag = quoted(unknownTag);
    return CLOSES.test(tag)
      ? { kind: 'syntax', reason: `{% ${tag} %} has nothing to close`, key: 'themes.problem.stray', params: { tag } }
      : { kind: 'unsupported', reason: `unknown tag "${tag}"`, key: 'themes.problem.unknownTag', params: { tag } };
  }
  const filter = /^undefined filter: ?(\S*)/.exec(message)?.[1];
  if (filter !== undefined) {
    const name = quoted(filter);
    return { kind: 'unsupported', reason: `undefined filter "${name}"`, key: 'themes.problem.unknownFilter', params: { filter: name } };
  }
  // slow-pattern: one line of an error, about one tag.
  const open = /^(?:tag|output) "?([\s\S]+?)"? not closed$/.exec(message)?.[1] ?? /^(\{% \w+ %\}) was never closed/.exec(message)?.[1];
  if (open !== undefined) {
    const tag = quoted(open);
    return { kind: 'syntax', reason: `${tag} is never closed`, key: 'themes.problem.notClosed', params: { tag } };
  }
  const missing = /^ENOENT: Failed to lookup "([^"]+)"/.exec(message)?.[1];
  if (missing !== undefined) return sayingMissing(missing);
  const detail = quoted(message);
  return {
    kind: unreadable ? 'syntax' : 'other',
    reason: detail,
    key: unreadable ? 'themes.problem.unreadable' : 'themes.problem.failed',
    params: { detail },
  };
}

/**
 * One line of an error about a template, with the file it was in when the line
 * does not name one itself: a section that uses a broken snippet is told so.
 */
export function readThemeProblem(message: string, file: string, unreadable: boolean): ThemeProblem {
  const line = message.split('\n')[0] ?? '';
  // slow-pattern: one line of an error.
  const at = /(?:, file:([^,]+))?(?:, line:(\d+), col:\d+)$/.exec(line);
  const named = at?.[1]?.replace(/^\/+/, '');
  return {
    file: named ? (/\.\w+$/.test(named) ? named : `${named}.liquid`) : file,
    line: at?.[2] ? Number(at[2]) : null,
    ...sayingOf(at ? line.slice(0, at.index) : line, unreadable),
  };
}

/** What is wrong with a JSON file of a theme, or null. */
export function jsonProblem(file: string, source: string): ThemeProblem | null {
  try {
    readThemeJson(source);
    return null;
  } catch (error) {
    if (!(error instanceof ThemeJsonError)) throw error;
    return {
      file,
      line: error.line,
      kind: 'syntax',
      reason: `it is not valid JSON (${quoted(error.message)})`,
      key: 'themes.problem.json',
      params: {},
    };
  }
}

/** `sections/hero.liquid:12`, as every report of a theme writes a place. */
export const placeOf = ({ file, line }: Pick<ThemeProblem, 'file' | 'line'>): string =>
  line === null ? file : `${file}:${line}`;
