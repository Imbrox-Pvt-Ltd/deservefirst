/**
 * Storefront · domain/theme-json.ts
 * The one reader of a theme's JSON: templates, section groups, settings,
 * translations and the schema inside a section.
 *
 * As the reference product documents it, such JSON may hold comments, written
 * as a block or to the end of a line, and a comma after the last entry. A theme
 * downloaded there has a generated comment at the top of every file its editor
 * writes. Nothing else is forgiven.
 *
 * Its documentation also says which files keep their comments: the settings
 * schema and the schemas of sections, which only people write. Templates,
 * groups, settings and translations lose them when they are saved.
 * Layer: domain (pure).
 */

export class ThemeJsonError extends Error {
  constructor(
    message: string,
    /** In the text as it was given, comments included. */
    readonly line: number,
  ) {
    super(message);
    this.name = 'ThemeJsonError';
  }
}

export function readThemeJson(source: string): unknown {
  try {
    // Most files are plain JSON, and are read once.
    return JSON.parse(source);
  } catch {
    const plain = withoutComments(source);
    try {
      return JSON.parse(plain);
    } catch (error) {
      throw new ThemeJsonError((error as Error).message, lineOf(plain, error as Error));
    }
  }
}

/**
 * The same text with spaces for what plain JSON does not have.
 *
 * Nothing moves, so a place in the result is the same place in the file.
 */
function withoutComments(source: string): string {
  const parts: string[] = [];
  let kept = 0;
  const blank = (from: number, to: number): void => {
    parts.push(source.slice(kept, from), source.slice(from, to).replace(/[^\r\n]/g, ' '));
    kept = to;
  };

  /** A comma nothing has followed yet, and the comments seen since. */
  let comma = -1;
  const since: (readonly [number, number])[] = [];
  const settle = (closes: boolean): void => {
    if (comma !== -1 && closes) blank(comma, comma + 1);
    for (const [from, to] of since) blank(from, to);
    comma = -1;
    since.length = 0;
  };

  let before = '';
  let at = 0;
  while (at < source.length) {
    const character = source[at]!;
    if (character === ' ' || character === '\n' || character === '\r' || character === '\t') {
      at += 1;
      continue;
    }
    if (character === '/') {
      const comment = endOfComment(source, at);
      // Not a comment, so the file is wrong here and what follows does not matter.
      if (comment === -1) break;
      since.push([at, comment]);
      at = comment;
      continue;
    }
    settle(character === '}' || character === ']');
    // `[,]` has a comma and no entry before it, and stays wrong.
    if (character === ',' && before !== '' && !'[{,:'.includes(before)) comma = at;
    at = character === '"' ? endOfString(source, at) : at + 1;
    before = character;
  }
  settle(false);
  return parts.join('') + source.slice(kept);
}

/** Where the comment that begins here ends, or -1 when none does. */
function endOfComment(source: string, from: number): number {
  if (source[from + 1] === '*') {
    const end = source.indexOf('*/', from + 2);
    return end === -1 ? -1 : end + 2;
  }
  if (source[from + 1] !== '/') return -1;
  const end = source.indexOf('\n', from);
  return end === -1 ? source.length : end;
}

function endOfString(source: string, from: number): number {
  for (let at = from + 1; at < source.length; at += 1) {
    if (source[at] === '\\') at += 1;
    else if (source[at] === '"') return at + 1;
  }
  return source.length;
}

/** The parser names a place for some mistakes only. */
function lineOf(text: string, error: Error): number {
  const named = /at position (\d+)/.exec(error.message)?.[1];
  let at = named === undefined ? text.length : Number(named);
  if (named === undefined && error.message.startsWith('Unexpected token')) {
    // The shortest beginning that already has this mistake ends with it.
    let sound = 0;
    while (at - sound > 1) {
      const middle = (sound + at) >> 1;
      if (hasWrongToken(text.slice(0, middle))) at = middle;
      else sound = middle;
    }
    at -= 1;
  }
  // Something missing at the end is missing after the last line that has anything.
  return text.slice(0, Math.min(at, text.trimEnd().length)).split('\n').length;
}

function hasWrongToken(text: string): boolean {
  try {
    JSON.parse(text);
    return false;
  } catch (error) {
    return (error as Error).message.startsWith('Unexpected token');
  }
}
