/**
 * Fitness · addresses.mjs
 * One route can be asked for in many spellings, so no rule in the API may decide
 * by the text of an address. `core/http/asked-address.ts` is where it is read.
 *
 * Taking the query from it stays allowed, written the one way it is everywhere.
 * Layer: tooling.
 */

import { lineOf, violation } from './context.mjs';

const READER = 'apps/api/src/core/http/asked-address.ts';
const QUERY_ONLY = /const \{ searchParams \} = new URL\(request\.url, 'http:\/\/internal'\)|new URL\(request\.url, 'http:\/\/internal'\)\.searchParams/g;
const ADDRESS = /\b(?:request|req|raw)\.url\b|\boriginalUrl\b/g;
/** Signs requests the API sends, not ones it is sent. */
const OUTGOING = 'apps/api/src/modules/files/infrastructure/sigv4.ts';

export const addressIsReadInOnePlace = {
  name: 'address-read-in-one-place',
  description: 'No rule in the API decides by the text of an address',
  run(sources) {
    const violations = [];
    for (const { relativePath, text } of sources) {
      if (!relativePath.startsWith('apps/api/src/') || relativePath === READER || relativePath === OUTGOING) continue;
      const blank = (match) => match.replace(/[^\n]/g, ' ');
      const code = text.replace(/\/\*[\s\S]*?\*\/|(?<=^|[^:'"`])\/\/[^\n]*/g, blank).replace(QUERY_ONLY, blank);
      for (const match of code.matchAll(ADDRESS)) {
        violations.push(violation(relativePath, lineOf(code, match.index), 'address-read-in-one-place',
          'ask `matchedRoute` or `askedAddress` in core/http/asked-address.ts: the same route has many spellings'));
      }
    }
    return violations;
  },
};
