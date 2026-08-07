/**
 * Storefront · engine/filters/json.ts
 * `{{ value | json }}` — a Liquid value as a JavaScript literal.
 *
 * This filter did not exist, and its absence was invisible in every test while
 * breaking the JavaScript of every real theme. Themes emit their settings into
 * an inline `<script>` as `cartType: {{ settings.cart_type | json }},`; with no
 * filter registered the expression rendered EMPTY, producing `cartType: ,` — a
 * syntax error that kills the whole script tag, so nothing on the page that
 * needs JavaScript works. The page still returned 200 and still looked like a
 * page, which is why nothing caught it.
 *
 * The rule that matters here is that this filter must NEVER render nothing.
 * A missing value is `null`, an unrepresentable one is `null`, and a cycle is
 * `null` — because every caller is splicing the result into a position where
 * the empty string is not valid syntax.
 *
 * Not marked `returnsHtml`. JSON is not markup, and `</script>` inside a string
 * is escaped below precisely so that this cannot end the tag it sits in.
 * Layer: engine.
 */

import type { FilterGroup } from '../types';

/**
 * The safe form of `JSON.stringify` for a value that came from a theme.
 *
 * Two hazards, both real:
 *
 * `</script>` inside a string ENDS THE SCRIPT TAG when the browser parses the
 * document, whatever the JSON says — the HTML parser runs first and does not
 * know it is inside a string. A product titled `</script><img onerror=...>`
 * would be stored XSS on every page that lists it. Escaping the `/` keeps the
 * value identical to JavaScript while making the sequence unrecognisable to the
 * HTML parser.
 *
 * U+2028 and U+2029 are line terminators in JavaScript but not in JSON, so a
 * value containing one parses as JSON and is a syntax error as a literal.
 */
function encode(value: unknown): string {
  let text: string;
  try {
    text = JSON.stringify(value, replacer);
  } catch {
    // A cycle, or a BigInt. Never the empty string — see the header.
    return 'null';
  }

  // `undefined`, a function or a symbol stringify to undefined, not to text.
  if (text === undefined) return 'null';

  return text
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/**
 * Turns engine values into plain data on the way through.
 *
 * A drop that knows how to present itself is asked; anything else is left to
 * `JSON.stringify`, which already calls `toJSON` when there is one.
 */
function replacer(_key: string, value: unknown): unknown {
  if (value === undefined) return null;

  if (value !== null && typeof value === 'object') {
    const candidate = value as { toLiquid?: () => unknown };
    if (typeof candidate.toLiquid === 'function') return candidate.toLiquid();
  }

  // A Map or a Set serialises as `{}` by default, which is a silent hole.
  if (value instanceof Map) return Object.fromEntries(value);
  if (value instanceof Set) return [...value];

  return value;
}

export const jsonFilters: FilterGroup = {
  name: 'json',
  filters: [
    {
      name: 'json',
      apply: (_context, value) => encode(value),
    },
  ],
};
