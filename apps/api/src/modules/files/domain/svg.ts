/**
 * Files · domain/svg.ts
 * An uploaded SVG, rebuilt from the parts that only draw.
 *
 * An SVG is a document that can carry script, and it is served from the same
 * origin as everything else. So the stored bytes are never the uploaded ones:
 * the source is read into tags and attributes, and a new document is written
 * from an allowlist. Nothing survives because a pattern failed to recognise it
 * — what is not understood is not written.
 *
 * A second wall stands behind this one: every file is served with a policy that
 * forbids script (`serving.ts`). Either would do; a CDN configured without the
 * header still has this. Layer: domain.
 */

import { setImmediate } from 'node:timers/promises';

/** Work done before others are let in. */
const TURN_MS = 8;

/**
 * What a drawing may hold, so that no one part of it keeps everybody waiting.
 * Of 9,700 on one computer, the most had 27 attributes in a tag, 6 KB of
 * stylesheet and 76 characters in a view box.
 */
const ATTRIBUTES_MAX = 1000;
const STYLE_MAX = 1024 * 1024;
const SIZE_MAX = 200;
/** Past this a value may only be a shape or a picture: see `plainLongValue`. */
const VALUE_MAX = 64 * 1024;
/** What any file may weigh: a quote is one character, and six once written down. */
const CLEAN_MAX = 20 * 1024 * 1024;
/** Written down as it goes: millions of pieces at the end are one long wait. */
const KEPT_PIECES = 10_000;
const KEPT_LENGTH = 1024 * 1024;

const ELEMENTS = new Set(
  ('svg g defs symbol use title desc path rect circle ellipse line polyline polygon text tspan textPath ' +
    'image clipPath mask pattern marker linearGradient radialGradient stop style switch filter feBlend ' +
    'feColorMatrix feComponentTransfer feComposite feConvolveMatrix feDiffuseLighting feDisplacementMap ' +
    'feDistantLight feDropShadow feFlood feFuncA feFuncB feFuncG feFuncR feGaussianBlur feMerge feMergeNode ' +
    'feMorphology feOffset fePointLight feSpecularLighting feSpotLight feTile feTurbulence').split(' '),
);

const NAMESPACES: Readonly<Record<string, string>> = {
  xmlns: 'http://www.w3.org/2000/svg',
  'xmlns:xlink': 'http://www.w3.org/1999/xlink',
};

const ENTITIES: Readonly<Record<string, string>> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };

const decode = (value: string): string =>
  value.replace(/&(?:#x([0-9a-f]+)|#(\d+)|([a-z]+));/gi, (whole, hex, decimal, name) => {
    if (name) return ENTITIES[String(name)] ?? '';
    const code = hex ? parseInt(String(hex), 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : whole;
  });

const encode = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const PIECE = 64 * 1024;
const REFERENCE_MAX = 32;

/** A long run of text in pieces, none ending inside a character reference. */
function* piecesOf(text: string): Generator<string> {
  for (let from = 0; from < text.length; ) {
    let to = from + PIECE;
    if (to < text.length) {
      // Only as far back as a reference is long: a text may hold none at all.
      const reference = text.slice(to - REFERENCE_MAX, to).lastIndexOf('&');
      if (reference !== -1) to += reference - REFERENCE_MAX;
    }
    yield text.slice(from, to);
    from = to;
  }
}

/** Same-document references only; a stylesheet is another way to fetch. */
function safeCss(css: string): boolean {
  if (/[\\<]|@import|expression\s*\(|javascript:|-moz-binding|behavior\s*:/i.test(css)) return false;
  // Everything after a `url(` must point into this document. Split rather than
  // matched as a pair, so an unclosed one is judged like any other.
  return css.split(/url\s*\(/i).slice(1).every((rest) => /^\s*(?:['"]\s*)?#/.test(rest));
}

function safeAttribute(element: string, name: string, value: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith('on')) return false;
  if (lower === 'xmlns' || lower.startsWith('xmlns:')) return NAMESPACES[lower] === value;
  if (lower === 'href' || lower === 'xlink:href') {
    if (value.trim().startsWith('#')) return true;
    return element === 'image' && /^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(value);
  }
  if (lower === 'xml:space' || lower === 'xml:lang') return true;
  if (lower.includes(':')) return false;
  return safeCss(value);
}

const SHAPE_MARK = /[^MmZzLlHhVvCcSsQqTtAaEe0-9.,+\-\s]/;
const PICTURE_START = /^data:image\/(?:png|jpeg|gif|webp);base64,/i;
const PICTURE_MARK = /[^A-Za-z0-9+/=\s]/;

/**
 * A value too long to be decoded and searched whole: one look through it for
 * anything but the few characters that shapes and pictures are written with.
 * None of those can open a tag, a reference or a `url(`. One character is
 * judged at a time, so nothing can hide by lying across two turns.
 */
function* plainLongValue(element: string, name: string, value: string): Generator<void, boolean> {
  let from = 0;
  let mark = SHAPE_MARK;
  if (name !== 'd' && name !== 'points') {
    if (element !== 'image' || (name !== 'href' && name !== 'xlink:href')) return false;
    const start = PICTURE_START.exec(value.slice(0, 32));
    if (start === null) return false;
    from = start[0].length;
    mark = PICTURE_MARK;
  }
  for (; from < value.length; from += PIECE) {
    yield;
    if (mark.test(value.slice(from, from + PIECE))) return false;
  }
  return true;
}

export interface CleanSvg {
  readonly body: Buffer;
  readonly width: number | null;
  readonly height: number | null;
}

const TOKEN = /<!--[\s\S]*?-->|<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!doctype[^>[]*(?:\[[\s\S]*?\]\s*)?>|<\/\s*([\w:.-]+)\s*>|<([\w:.-]+)((?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*)\s*(\/?)>|([^<]+)/giy;

/** The rebuilt document, or null when the source is not a well-formed SVG. */
export function cleanSvg(source: string): CleanSvg | null {
  const work = cleaning(source);
  for (;;) {
    const step = work.next();
    if (step.done) return step.value;
  }
}

/** The same, letting everybody else go in between: a drawing may be 20 MB. */
export async function cleanSvgInTurns(source: string): Promise<CleanSvg | null> {
  const work = cleaning(source);
  // Reading the file as text took a turn of its own.
  await setImmediate();
  for (let since = performance.now(); ; ) {
    const step = work.next();
    if (step.done) return step.value;
    if (performance.now() - since > TURN_MS) {
      await setImmediate();
      since = performance.now();
    }
  }
}

/** Yields after every piece of work small enough not to be noticed. */
function* cleaning(source: string): Generator<void, CleanSvg | null> {
  const done: Buffer[] = [];
  let doneBytes = 0;
  let out: string[] = [];
  let outLength = 0;
  const write = (piece: string): void => {
    out.push(piece);
    outLength += piece.length;
    if (out.length > KEPT_PIECES || outLength > KEPT_LENGTH) writeDown();
  };
  const writeDown = (): void => {
    const bytes = Buffer.from(out.join(''), 'utf8');
    out = [];
    outLength = 0;
    doneBytes += bytes.length;
    if (doneBytes <= CLEAN_MAX) done.push(bytes);
  };
  /** Open elements; `kept` is false for one being dropped with its children. */
  const stack: { readonly name: string; readonly kept: boolean }[] = [];
  let size: Pick<CleanSvg, 'width' | 'height'> | null = null;
  let style: string | null = null;

  // Its own copy: it remembers where it is, and two drawings may take turns.
  // pattern-from: TOKEN, above.
  const token = new RegExp(TOKEN);
  const text = source.replace(/^\uFEFF/, '').trim();
  while (token.lastIndex < text.length) {
    yield;
    if (doneBytes > CLEAN_MAX) return null;
    const match = tokenAt(token, text);
    if (!match) return null;
    const [whole, cdata, closing, opening, rawAttributes = '', selfClosing, characters] = match;
    const inside = stack.at(-1);
    const live = inside === undefined || inside.kept;

    if (opening !== undefined) {
      const name = opening.replace(/^svg:/, '');
      if (stack.length === 0 && (size !== null || name !== 'svg')) return null;
      const kept = live && ELEMENTS.has(name);
      if (kept) {
        const attributes: Record<string, string> = {};
        let count = 0;
        // slow-pattern: what TOKEN let through, where every name has its `="value"`.
        for (const [, key, double, single] of rawAttributes.matchAll(/([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) {
          yield;
          const raw = double ?? single ?? '';
          count += 1;
          if (count > ATTRIBUTES_MAX) return null;
          if (raw.length > VALUE_MAX) {
            if (!(yield* plainLongValue(name, key!, raw))) return null;
            attributes[key!] = raw;
            continue;
          }
          const value = decode(raw);
          if (safeAttribute(name, key!, value)) attributes[key!] = value;
        }
        if (stack.length === 0) {
          size = sizeOf(attributes);
          attributes.xmlns = NAMESPACES.xmlns!;
          if (rawAttributes.includes('xmlns:xlink') || text.includes('xlink:href')) {
            attributes['xmlns:xlink'] = NAMESPACES['xmlns:xlink']!;
          }
        }
        write(`<${name}`);
        for (const [key, value] of Object.entries(attributes)) {
          yield;
          // `plainLongValue` let a long one through: there is nothing to encode.
          write(value.length > VALUE_MAX ? ` ${key}="${value}"` : ` ${key}="${encode(value)}"`);
        }
        write(selfClosing ? '/>' : '>');
        if (name === 'style' && !selfClosing) style = '';
      }
      if (!selfClosing) stack.push({ name, kept });
      continue;
    }

    if (closing !== undefined) {
      const open = stack.pop();
      if (!open || open.name !== closing.replace(/^svg:/, '')) return null;
      if (!open.kept) continue;
      if (open.name === 'style') {
        if (style !== null && safeCss(style)) write(encode(style));
        style = null;
      }
      write(`</${open.name}>`);
      continue;
    }

    const said = cdata ?? characters;
    if (said === undefined || whole === '' || !live || stack.length === 0) {
      // Prose outside the root element is not an SVG.
      if (stack.length === 0 && characters !== undefined && characters.trim() !== '') return null;
      continue;
    }
    for (const piece of piecesOf(said)) {
      yield;
      const content = cdata === undefined ? decode(piece) : piece;
      if (style === null) write(encode(content));
      else if (style.length + content.length > STYLE_MAX) return null;
      else style += content;
    }
  }

  if (size === null || stack.length > 0) return null;
  writeDown();
  if (doneBytes > CLEAN_MAX) return null;
  return { body: Buffer.concat(done), ...size };
}

/** An attribute list long enough to exhaust the engine is not a drawing. */
function tokenAt(token: RegExp, text: string): RegExpExecArray | null {
  try {
    return token.exec(text);
  } catch {
    return null;
  }
}

function sizeOf(attributes: Readonly<Record<string, string>>): Pick<CleanSvg, 'width' | 'height'> {
  const short = (value = ''): string => (value.length > SIZE_MAX ? '' : value);
  const pixels = (value: string | undefined): number | null => {
    const match = /^\s*(\d+(?:\.\d+)?)(?:px)?\s*$/.exec(short(value));
    return match ? Math.round(Number(match[1])) || null : null;
  };
  const box = short(attributes.viewBox).trim().split(/[\s,]+/);
  return {
    width: pixels(attributes.width) ?? pixels(box[2]),
    height: pixels(attributes.height) ?? pixels(box[3]),
  };
}
