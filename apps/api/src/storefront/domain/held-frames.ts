/**
 * Storefront · domain/held-frames.ts
 * Takes the address off everything in a page that would open another site.
 *
 * A frame, an object or an embed keeps its address under a name no browser
 * loads (`data-df-src`), until the visitor's answer lets the script put it back.
 * Held is whatever is not PLAINLY the store's own: the script looks again with
 * the browser's own reading of the address and releases what is.
 *
 * The attributes are read as a browser reads them, so a `>` in a title does not
 * end the tag. A theme also keeps markup in its scripts, where a quote may be
 * written `\"`: a tag without an address in the first reading gets that one too.
 * Layer: domain (pure).
 */

/** What each element opens. `srcdoc` holds a page, which may open more. */
const OPENS: Readonly<Record<string, readonly string[]>> = {
  iframe: ['src', 'srcdoc'],
  frame: ['src'],
  object: ['data'],
  embed: ['src'],
};

interface Attribute {
  readonly name: string;
  readonly at: number;
  readonly value: string;
}

/** Tags without an end that are read in full. Past these a tag ends at the first `>`. */
const ENDLESS_MAX = 20;

const SPACE = /[\s/]/;
const NAME_END = /[\s/>=]/;
const VALUE_END = /[\s>]/;

/** The next place that matches, one character at a time, or the end of the text. */
function until(html: string, from: number, end: RegExp): number {
  let at = from;
  while (at < html.length && !end.test(html[at]!)) at += 1;
  return at;
}

function past(html: string, from: number, skip: RegExp): number {
  let at = from;
  while (at < html.length && skip.test(html[at]!)) at += 1;
  return at;
}

/** The attributes of the tag whose name ends at `from`, or null when it never ends. */
function attributesAt(html: string, from: number, escaped: boolean): { readonly attributes: Attribute[]; readonly end: number } | null {
  const attributes: Attribute[] = [];
  let at = from;
  for (;;) {
    at = past(html, at, SPACE);
    if (at >= html.length) return null;
    if (html[at] === '>') return { attributes, end: at };
    const start = at;
    // A `=` where a name should begin is part of the name.
    at = until(html, at + 1, NAME_END);
    const name = html.slice(start, at).toLowerCase();
    const equals = past(html, at, /\s/);
    if (html[equals] !== '=') {
      attributes.push({ name, at: start, value: '' });
      continue;
    }
    at = past(html, equals + 1, /\s/);
    const slash = escaped && html[at] === '\\' ? '\\' : '';
    const quote = html[at + slash.length];
    if (quote === '"' || quote === "'") {
      const open = at + slash.length + 1;
      const close = html.indexOf(slash + quote, open);
      if (close === -1) return null;
      attributes.push({ name, at: start, value: html.slice(open, close) });
      at = close + slash.length + 1;
    } else {
      const open = at;
      at = until(html, at, VALUE_END);
      attributes.push({ name, at: start, value: html.slice(open, at) });
    }
  }
}

const NAMED: Readonly<Record<string, string>> = {
  amp: '&', colon: ':', sol: '/', bsol: '\\', tab: '\t', newline: '\n', quot: '"', apos: "'", lt: '<', gt: '>',
};

function decoded(value: string): string {
  return value.replace(/&(?:#x([0-9a-f]{1,8})|#(\d{1,8})|(amp|colon|sol|bsol|tab|newline|quot|apos|lt|gt));?/gi, (whole, hex, decimal, name) => {
    if (name) return NAMED[String(name).toLowerCase()] ?? whole;
    const code = hex ? parseInt(String(hex), 16) : Number(decimal);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : ' ';
  });
}

/** Far more than an address of a page of the store has. */
const ADDRESS_MAX = 2000;

/** An address on the page's own host, without a doubt. */
function isOwn(value: string): boolean {
  if (value.length > ADDRESS_MAX) return false;
  // A browser drops tabs and line breaks wherever they are, and any control character around it.
  // eslint-disable-next-line no-control-regex
  const address = decoded(value).replace(/[\t\n\r]/g, '').replace(/^[\u0000-\u0020]+/, '').trimEnd();
  if (address === '' || address === 'about:blank') return true;
  // Quotes, braces and backslashes: a script puts this one together, or a browser reads it otherwise.
  return !/^\/\/|^[a-z][a-z0-9+.-]*:|["'`{}<>\\\s]/i.test(address);
}

/** A page inside the page that names nothing outside. */
const isPlainPage = (value: string): boolean => {
  const page = decoded(value).replace(/[\t\n\r]/g, '');
  return !/[\\/]{2}|[a-z0-9]:\S|&(?!(?:amp|lt|gt|quot|nbsp);|\s|$)/i.test(page);
};

export function withFramesHeld(html: string): string {
  let out = '';
  let written = 0;
  let endless = 0;
  const start = /<(iframe|frame|object|embed)(?=[\s/>])/gi;
  for (let found = start.exec(html); found; found = start.exec(html)) {
    const from = start.lastIndex;
    const first = html.indexOf('>', from);
    if (first === -1) break;
    const opens = OPENS[found[1]!.toLowerCase()]!;
    const addresses = (all: readonly Attribute[]) => all.filter(({ name }) => opens.includes(name));

    let tag = endless < ENDLESS_MAX ? attributesAt(html, from, false) : null;
    if (tag === null) {
      endless += 1;
      tag = attributesAt(html.slice(from, first + 1).replace(/["']/g, ' '), 0, false);
      tag = tag && { end: first, attributes: tag.attributes.map((one) => ({ ...one, at: one.at + from })) };
    }
    if (tag && addresses(tag.attributes).length === 0 && endless < ENDLESS_MAX && html.slice(from, tag.end).includes('\\')) {
      const inScript = attributesAt(html, from, true);
      if (inScript === null) endless += 1;
      else if (addresses(inScript.attributes).length > 0) tag = inScript;
    }
    if (!tag) continue;

    const all = addresses(tag.attributes);
    // `\"` around a value in a script is not part of it.
    const bare = (value: string) => value.replace(/^\\["']/, '').replace(/\\["']$/, '');
    if (all.some(({ name, value }) => !(name === 'srcdoc' ? isPlainPage(value) : isOwn(bare(value))))) {
      // Every one of them: without the first, a browser would take the second.
      for (const { name, at } of all) {
        out += `${html.slice(written, at)}data-df-${name}`;
        written = at + name.length;
      }
    }
    start.lastIndex = Math.max(tag.end, from);
  }
  return out + html.slice(written);
}
