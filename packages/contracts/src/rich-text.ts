/**
 * Contracts · rich-text.ts
 * The HTML a merchant may put in a body, and nothing else.
 *
 * A page body is rendered by the theme as `{{ page.content }}` — unescaped, and
 * deliberately so: that is what the reference product does, and auto-escaping
 * would double-escape every theme written against it. Which means whatever is
 * stored is executed in the shopper's browser. Nothing sanitised it, so a
 * `<script>` typed into the page editor ran on the storefront for every visitor:
 * a stored cross-site scripting hole reachable by anyone holding
 * `content.manage`, including a partner an agency granted it to.
 *
 * This sanitises on the WAY IN, so what is stored is already safe and the
 * storefront keeps rendering it raw. Sanitising on the way out instead would
 * mean every reader — theme, API, export, the next storefront somebody writes —
 * had to remember to do it, and the one that forgot would be the hole.
 *
 * The direction is allow-list, not block-list: the input is tokenised and only
 * recognised tags and attributes are RE-EMITTED. Anything unrecognised is
 * dropped rather than inspected for badness, because a block-list is a list of
 * the attacks somebody thought of.
 * It lives in contracts rather than in the API because the page editor renders
 * a preview from it. Two implementations — one deciding what is stored, one
 * deciding what the merchant is shown — would agree right up until somebody
 * changed one of them, and the editor would start promising markup the server
 * strips. Same grammar, one copy, like the list-query parser next door.
 *
 * Two profiles. The DEFAULT is the strict one and is what every caller gets
 * without asking. `staffContent` is asked for by name, for post and page bodies
 * written by the store's own staff, and adds a first-level heading, colour,
 * alignment, image layout and video (see `rich-text-staff.ts`). Never pass it text a visitor can submit.
 * Layer: contracts (pure).
 */

import { buildVideoEmbed, buildVideoFile, rebuildImageStyle, rebuildStaffStyle } from './rich-text-staff';

/** `default` is the strict grammar; `staffContent` must be asked for by name. */
export type RichTextProfile = 'default' | 'staffContent';

/** Tags a body may contain. Anything else is unwrapped or dropped. */
const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr',
  'strong', 'b', 'em', 'i', 'u', 's', 'sup', 'sub', 'code', 'pre',
  'h2', 'h3', 'h4', 'h5', 'h6',
  'ul', 'ol', 'li',
  'blockquote',
  'a', 'img',
  'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'span', 'div',
]);

/** Allowed to staff only: a visitor's words never outrank the page's own title, and hold no picture with a caption. */
const STAFF_TAGS = new Set(['h1', 'figure', 'figcaption']);

/** Tags whose CONTENT is dropped too, not just their markup. */
const DROP_WITH_CONTENT = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template',
  // SVG and MathML can carry script and event handlers of their own, and
  // supporting them properly is a bigger surface than a page body needs.
  'svg', 'math',
]);

/** How far into a `<video>` its first source is looked for. Further would be slow on many of them. */
const SOURCES_MAX = 4096;

/** Tags that never have a closing partner. */
const VOID_TAGS = new Set(['br', 'hr', 'img']);

/** Per-tag attribute allow-list. Everything else is dropped, `on*` included. */
const ALLOWED_ATTRIBUTES: Record<string, ReadonlySet<string>> = {
  a: new Set(['href', 'title', 'target', 'rel']),
  img: new Set(['src', 'alt', 'title', 'width', 'height', 'loading']),
  ol: new Set(['start']),
  td: new Set(['colspan', 'rowspan']),
  th: new Set(['colspan', 'rowspan', 'scope']),
};

/** Attributes any allowed tag may carry. */
const GLOBAL_ATTRIBUTES = new Set(['title']);

/**
 * Schemes a link or image may use.
 *
 * `javascript:` is the obvious one. `data:` is the less obvious one: a
 * `data:text/html` or `data:image/svg+xml` payload carries its own script, so
 * it is refused even for images.
 */
const SAFE_SCHEME = /^(https?:|mailto:|tel:)/i;

function isSafeUrl(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed === '') return false;

  /**
   * Control characters first.
   *
   * `java\tscript:alert(1)` is a URL browsers happily run and a naive scheme
   * check happily passes, because the tab is stripped during parsing rather
   * than during our comparison.
   */
  // Spelled as escapes, so this file is text to every tool that reads it.
  if (/[\u0000-\u001f\u007f]/.test(trimmed)) return false;

  // Relative and root-relative stay on this store, which is the common case.
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  if (trimmed.startsWith('#')) return true;
  // Protocol-relative `//evil.test` is an absolute URL wearing a disguise.
  if (trimmed.startsWith('//')) return false;

  if (SAFE_SCHEME.test(trimmed)) return true;

  // No scheme at all — a bare `page.html` or `mail@example.com` style value.
  return !/^[a-z][a-z0-9+.-]*:/i.test(trimmed);
}

/**
 * An `&` that does not already begin a character reference.
 *
 * What arrives here is HTML, where `A & B` is already spelled `A &amp; B`.
 * Escaping that `&` again stores `&amp;amp;`, and once more on each later save.
 *
 * Keeping a reference is safe because a reference is always TEXT to a browser:
 * `&lt;script&gt;` prints a tag and can never open one, in any spelling. Only a
 * complete one is kept. `&#60script` with no semicolon has its `&` escaped, so
 * nothing downstream is left to guess where the reference ends.
 */
const BARE_AMPERSAND = /&(?!(?:#\d{1,7}|#x[0-9a-f]{1,6}|[a-z][a-z0-9]{1,31});)/gi;
/**
 * In a URL only the references that cannot spell a scheme or a host survive;
 * any other is escaped into plain text.
 */
const BARE_URL_AMPERSAND = /&(?!(?:amp|lt|gt|quot|#39);)/g;

const escapeAngles = (value: string): string => value.replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escapeQuotes = (value: string): string => value.replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const escapeText = (value: string): string => escapeAngles(value.replace(BARE_AMPERSAND, '&amp;'));
const escapeAttribute = (value: string, isUrl: boolean): string =>
  escapeQuotes(escapeAngles(value.replace(isUrl ? BARE_URL_AMPERSAND : BARE_AMPERSAND, '&amp;')));

/** An unreadable character reference makes the address unsafe, not the save fail. */
function isSafeEncodedUrl(value: string): boolean {
  try {
    return isSafeUrl(decodeForChecking(value));
  } catch {
    return false;
  }
}

interface Attribute {
  readonly name: string;
  readonly value: string;
}

/**
 * Reads the attributes of one tag.
 *
 * Hand-written rather than a regex over the whole tag, because attribute values
 * may contain `>` inside quotes and a regex that stops at the first `>` cuts a
 * tag in half — which is how a sanitiser ends up emitting the second half as
 * text and reassembling an attack.
 */
function parseAttributes(source: string): Attribute[] {
  const attributes: Attribute[] = [];
  let index = 0;

  while (index < source.length) {
    while (index < source.length && /[\s/]/.test(source[index] as string)) index += 1;
    if (index >= source.length) break;

    let name = '';
    while (index < source.length && !/[\s=/>]/.test(source[index] as string)) {
      name += source[index];
      index += 1;
    }
    if (name === '') break;

    while (index < source.length && /\s/.test(source[index] as string)) index += 1;

    let value = '';
    if (source[index] === '=') {
      index += 1;
      while (index < source.length && /\s/.test(source[index] as string)) index += 1;

      const quote = source[index];
      if (quote === '"' || quote === "'") {
        index += 1;
        while (index < source.length && source[index] !== quote) {
          value += source[index];
          index += 1;
        }
        index += 1;
      } else {
        while (index < source.length && !/[\s>]/.test(source[index] as string)) {
          value += source[index];
          index += 1;
        }
      }
    }

    attributes.push({ name: name.toLowerCase(), value });
  }

  return attributes;
}

/** Decodes the entities an attacker hides a scheme behind, for checking only. */
function decodeForChecking(value: string): string {
  return value
    .replace(/&#x([0-9a-f]+);?/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);?/g, (_, dec) => String.fromCodePoint(Number.parseInt(dec, 10)))
    .replace(/&colon;/gi, ':')
    .replace(/&tab;/gi, '\t')
    .replace(/&newline;/gi, '\n');
}

export interface SanitiseResult {
  readonly html: string;
  /** What was removed, so a screen can say so rather than silently editing. */
  readonly removed: readonly string[];
}

/**
 * The body, with everything the storefront must not run taken out.
 *
 * Returns what it removed as well as the result: a merchant who pastes from a
 * word processor and silently loses half their formatting will assume the save
 * failed, and one whose tracking snippet vanished needs to be told why.
 */
export function sanitiseRichText(
  input: string,
  profile: RichTextProfile = 'default',
): SanitiseResult {
  const staff = profile === 'staffContent';
  const removed = new Set<string>();
  const open: string[] = [];
  /** How many of each are open, so a stray closer is known without looking. */
  const depths = new Map<string, number>();
  /** Where the next `</video>` is. Looked for again only once it is behind. */
  let videoEnd = 0;
  let out = '';
  let index = 0;

  while (index < input.length) {
    const next = input.indexOf('<', index);

    if (next === -1) {
      out += escapeText(input.slice(index));
      break;
    }

    if (next > index) out += escapeText(input.slice(index, next));

    // A comment can hide markup from a naive parser; drop it whole.
    if (input.startsWith('<!--', next)) {
      const end = input.indexOf('-->', next + 4);
      index = end === -1 ? input.length : end + 3;
      continue;
    }

    // A doctype or processing instruction has no place in a body.
    if (input.startsWith('<!', next) || input.startsWith('<?', next)) {
      const end = input.indexOf('>', next);
      index = end === -1 ? input.length : end + 1;
      continue;
    }

    /**
     * No space between `<` and the name.
     *
     * A browser only starts a tag when the name follows the `<` immediately, so
     * `a < b` is text. Allowing whitespace here — which the first version did —
     * turned a merchant's arithmetic into an opening `<b>`: the sanitiser
     * inventing markup that was never in the input.
     */
    const match = /^<(\/?)([a-zA-Z][a-zA-Z0-9-]*)/.exec(input.slice(next));
    if (!match) {
      // A `<` that starts nothing is text a merchant typed.
      out += '&lt;';
      index = next + 1;
      continue;
    }

    const closing = match[1] === '/';
    const tag = (match[2] as string).toLowerCase();

    // Find the end of the tag, respecting quoted attribute values.
    let cursor = next + match[0].length;
    let quote: string | null = null;
    while (cursor < input.length) {
      const character = input[cursor] as string;
      if (quote) {
        if (character === quote) quote = null;
      } else if (character === '"' || character === "'") {
        quote = character;
      } else if (character === '>') {
        break;
      }
      cursor += 1;
    }
    const inside = input.slice(next + match[0].length, cursor);
    index = cursor + 1;

    if (DROP_WITH_CONTENT.has(tag)) {
      /**
       * A known video, rebuilt. Its content is still skipped below, so what an
       * iframe wrapped is dropped whether or not the frame itself was kept.
       */
      const embed = staff && tag === 'iframe' && !closing ? staffEmbed(inside) : null;
      if (embed) out += embed;
      else if (!(staff && tag === 'iframe' && closing)) removed.add(tag);
      if (!closing) {
        /**
         * Skip to the matching close, so the CONTENT goes with the tag.
         * Unwrapping `<script>` and keeping its body would emit the payload as
         * text — harmless on its own, and reassembled by the next thing that
         * concatenates it.
         */
        // pattern-from: a tag name on our own list of what to drop.
        const close = new RegExp(`<\\s*/\\s*${tag}\\s*>`, 'i').exec(input.slice(index));
        index = close ? index + close.index + close[0].length : input.length;
      }
      continue;
    }

    if (staff && tag === 'video' && !closing) {
      if (videoEnd !== -1 && videoEnd < index) videoEnd = findFrom(/<\/video/gi, input, index);
      const player = staffVideo(inside, videoEnd === -1 ? '' : input.slice(index, Math.min(videoEnd, index + SOURCES_MAX)));
      if (player) {
        out += player;
        // Its content is for a browser that has no player.
        const end = videoEnd === -1 ? -1 : input.indexOf('>', videoEnd);
        if (end !== -1) index = end + 1;
        continue;
      }
    }

    if (!ALLOWED_TAGS.has(tag) && !(staff && STAFF_TAGS.has(tag))) {
      // Unwrapped, not dropped: the text a merchant wrote inside an unknown
      // tag is still their content.
      removed.add(tag);
      continue;
    }

    if (closing) {
      if (!depths.get(tag)) continue; // A stray closer closes nothing.
      // Close anything left open inside it, innermost first.
      for (let closed = ''; closed !== tag; ) {
        closed = open.pop() as string;
        depths.set(closed, (depths.get(closed) as number) - 1);
        out += `</${closed}>`;
      }
      continue;
    }

    const allowed = ALLOWED_ATTRIBUTES[tag] ?? new Set<string>();
    const kept: string[] = [];
    let target = false;
    let styled = false;

    for (const attribute of parseAttributes(inside)) {
      if (staff && attribute.name === 'style' && (tag === 'img' || !VOID_TAGS.has(tag))) {
        const style = (tag === 'img' ? rebuildImageStyle : rebuildStaffStyle)(attribute.value);
        if (style.dropped) removed.add('style');
        // The first `style` wins, which is also how a browser reads a repeat.
        if (style.css !== '' && !styled) {
          styled = true;
          kept.push(`style="${style.css}"`);
        }
        continue;
      }

      if (!allowed.has(attribute.name) && !GLOBAL_ATTRIBUTES.has(attribute.name)) {
        // Every `on*` handler lands here, along with `style` and anything else
        // nobody thought to name.
        if (attribute.name.startsWith('on') || attribute.name === 'style') {
          removed.add(attribute.name);
        }
        continue;
      }

      if (attribute.name === 'href' || attribute.name === 'src') {
        if (!isSafeEncodedUrl(attribute.value)) {
          removed.add(`${tag}[${attribute.name}]`);
          continue;
        }
      }

      if (attribute.name === 'start' && !/^\d{1,6}$/.test(attribute.value)) continue;
      if (attribute.name === 'target') target = true;
      const isUrl = attribute.name === 'href' || attribute.name === 'src';
      kept.push(`${attribute.name}="${escapeAttribute(attribute.value, isUrl)}"`);
    }

    /**
     * A new tab gets `rel="noopener"`.
     *
     * Without it the opened page can reach back through `window.opener` and
     * navigate the store — and a merchant linking to a supplier has not agreed
     * to that.
     */
    if (tag === 'a' && target && !kept.some((entry) => entry.startsWith('rel='))) {
      kept.push('rel="noopener noreferrer"');
    }

    out += `<${tag}${kept.length > 0 ? ` ${kept.join(' ')}` : ''}>`;
    if (!VOID_TAGS.has(tag)) {
      open.push(tag);
      depths.set(tag, (depths.get(tag) ?? 0) + 1);
    }
  }

  // Anything still open is closed, so a truncated paste cannot swallow the rest
  // of the page it is rendered into.
  for (let depth = open.length - 1; depth >= 0; depth -= 1) out += `</${open[depth]}>`;

  return { html: out, removed: [...removed].sort() };
}

/** A video iframe rebuilt from its attributes, or null when it is not one we frame. */
function staffEmbed(inside: string): string | null {
  const attributes = parseAttributes(inside);
  const value = (name: string) => attributes.find((attribute) => attribute.name === name)?.value;
  return buildVideoEmbed({
    // `&amp;` is how an attribute spells `&`; any other reference fails the grammar.
    src: (value('src') ?? '').replace(/&amp;/g, '&'),
    title: escapeAttribute((value('title') ?? '').trim(), false),
    width: value('width'),
    height: value('height'),
  });
}

/** Where a pattern next matches, or -1. */
function findFrom(pattern: RegExp, input: string, from: number): number {
  pattern.lastIndex = from;
  return pattern.exec(input)?.index ?? -1;
}

/** The address of something to load, escaped, or null when it is not one we allow. */
function loadable(value: string | undefined): string | null {
  const address = (value ?? '').trim();
  if (!/^(?:https?:\/\/|\/)/i.test(address) || !isSafeEncodedUrl(address)) return null;
  return escapeAttribute(address, true);
}

/** A video player rebuilt from its attributes, or from the first source inside it. */
function staffVideo(inside: string, content: string): string | null {
  const attributes = parseAttributes(inside);
  const value = (name: string) => attributes.find((attribute) => attribute.name === name)?.value;
  let src = loadable(value('src'));
  if (!src) {
    const at = content.search(/<source\s/i);
    const end = at === -1 ? -1 : content.indexOf('>', at);
    if (end === -1) return null;
    const source = parseAttributes(content.slice(at + '<source'.length, end));
    src = loadable(source.find((attribute) => attribute.name === 'src')?.value);
  }
  if (!src) return null;
  return buildVideoFile({
    src,
    poster: loadable(value('poster')),
    title: escapeAttribute((value('title') ?? '').trim(), false),
    width: value('width'),
    height: value('height'),
  });
}

/** Whether sanitising would change the input — for tests and for messages. */
export const isRichTextClean = (input: string, profile: RichTextProfile = 'default'): boolean =>
  sanitiseRichText(input, profile).html === input;
