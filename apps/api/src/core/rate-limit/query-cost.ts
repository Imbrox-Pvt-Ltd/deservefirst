/**
 * Core · rate-limit/query-cost.ts
 * What one GraphQL document costs against `graphqlCost`.
 *
 * A request counter cannot tell `{ shop { name } }` from a query that walks
 * every connection three levels down. §23.2 and §30.5 ask for the second
 * number: charging every query 1 would be a request counter wearing the cost
 * bucket's name, which is the theatre B82-042 refused to close the gap with.
 *
 * There is still no executor. The cost is computed from the document itself so
 * the ceiling can fire before any resolver would have run — the same reason
 * auth is charged before the password hash.
 * Layer: core.
 */

function isIdentStart(ch: string): boolean {
  return (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_';
}

function isIdentPart(ch: string): boolean {
  return isIdentStart(ch) || (ch >= '0' && ch <= '9');
}

/**
 * Comments, strings and block strings removed so a field name written inside
 * them is not charged, and a `{` inside them does not change depth.
 */
function stripNoise(document: string): string {
  let out = '';
  let i = 0;
  while (i < document.length) {
    const ch = document[i]!;
    if (ch === '#') {
      while (i < document.length && document[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '"' && document[i + 1] === '"' && document[i + 2] === '"') {
      i += 3;
      while (i < document.length && !(document[i] === '"' && document[i + 1] === '"' && document[i + 2] === '"')) {
        i += 1;
      }
      i = Math.min(document.length, i + 3);
      out += '""';
      continue;
    }
    if (ch === '"') {
      i += 1;
      while (i < document.length && document[i] !== '"') {
        if (document[i] === '\\') i += 1;
        i += 1;
      }
      i += 1;
      out += '""';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

function skipParens(source: string, start: number): number {
  let depth = 0;
  let i = start;
  while (i < source.length) {
    if (source[i] === '(') depth += 1;
    else if (source[i] === ')') {
      depth -= 1;
      if (depth === 0) return i + 1;
    }
    i += 1;
  }
  return source.length;
}

/**
 * Cost of a GraphQL document.
 *
 * Each field costs `1 + depth`, so a nested selection is strictly more
 * expensive than a flat one with the same field count. Aliases are not fields;
 * the name they rename is. An empty or unreadable document still costs 1, so a
 * flood of blanks spends the budget rather than bypassing it.
 */
export function queryCost(document: string): number {
  const source = stripNoise(document);
  let depth = 0;
  let cost = 0;
  let i = 0;

  while (i < source.length) {
    const ch = source[i]!;
    if (ch === '{') {
      depth += 1;
      i += 1;
      continue;
    }
    if (ch === '}') {
      depth = Math.max(0, depth - 1);
      i += 1;
      continue;
    }
    if (!isIdentStart(ch)) {
      i += 1;
      continue;
    }

    i += 1;
    while (i < source.length && isIdentPart(source[i]!)) i += 1;

    let j = i;
    while (j < source.length && (source[j] === ' ' || source[j] === '\n' || source[j] === '\t' || source[j] === '\r' || source[j] === ',')) {
      j += 1;
    }

    // `alias: field` — the alias is not a selection, the field is.
    if (source[j] === ':') {
      i = j + 1;
      continue;
    }

    // Arguments are not selections. Skipping them keeps `first` in
    // `products(first: 10)` from being charged as a field of its own.
    if (source[j] === '(') {
      i = skipParens(source, j);
    }

    // Operation names, fragment names and type conditions sit outside `{…}`.
    // Counting only inside a selection set is what keeps `query GetShop` from
    // being charged as a field named GetShop.
    if (depth < 1) continue;

    cost += 1 + depth;
  }

  return Math.max(1, cost);
}
