/**
 * Core · tenant-context/table-references.ts
 * Which tables a statement reads or writes, and which of them it confines to a
 * store.
 *
 * Each mention of a table is judged by itself: in the statement or subquery it
 * stands in, by the name it has there. A store named for the outer table says
 * nothing about the one inside, and a store named for one side of a join says
 * nothing about the other, unless the two columns are compared.
 *
 * It reads the shape the query adapter writes, and is not a parser of SQL. It
 * does not weigh `OR`: a condition counts wherever it stands.
 * Layer: core.
 */

export interface TableReference {
  readonly table: string;
  /** What its columns are called by: the alias, or else its own name. */
  readonly name: string;
  readonly confined: boolean;
}

interface Mention {
  readonly table: string;
  readonly name: string;
  confined: boolean;
}
interface Scope {
  readonly outer: Scope | null;
  readonly mentions: Mention[];
  /** What was compared with `store_id`, to be settled when all names are known. */
  readonly named: { readonly by: string | null; readonly with: string | null }[];
}

/** Strings first, so that nothing in one is taken for SQL. */
const TOKEN = /'(?:[^'\\]|\\.|'')*'|[a-z_][a-z0-9_$]*|<=>|<>|!=|>=|<=|::|[()=.,<>]|\$\d+|[?:]|\S/gi;
const WORD = /^[a-z_]/i;
const NOT_AN_ALIAS = new Set([
  'on', 'where', 'set', 'inner', 'left', 'right', 'cross', 'join', 'group', 'order', 'limit', 'offset', 'having',
  'for', 'lock', 'union', 'values', 'using', 'returning', 'select', 'force', 'use', 'ignore', 'natural', 'straight_join',
]);

export function tableReferences(sql: string): readonly TableReference[] {
  const tokens = [...sql.replace(/[`"[\]]/g, '').matchAll(TOKEN)].map((match) => match[0]);
  const word = (at: number): string => (WORD.test(tokens[at] ?? '') ? tokens[at]!.toLowerCase() : '');

  const all: Mention[] = [];
  const scopes: Scope[] = [];
  const open = (outer: Scope | null): Scope => {
    const scope = { outer, mentions: [], named: [] };
    scopes.push(scope);
    return scope;
  };
  let scope = open(null);
  /** What each open bracket goes back to. Only a subquery is a scope of its own. */
  const brackets: Scope[] = [];
  /** A store named before this is a column, as in the list of an INSERT. */
  const conditions = new Set<Scope>();

  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]!;
    if (token === '(') {
      brackets.push(scope);
      if (word(at + 1) === 'select') scope = open(scope);
      continue;
    }
    if (token === ')') {
      scope = brackets.pop() ?? scope;
      continue;
    }
    const keyword = word(at);
    if (keyword === 'where' || keyword === 'on') conditions.add(scope);

    // `FOR UPDATE` and `ON DUPLICATE KEY UPDATE` name no table.
    const names = ['from', 'join', 'into'].includes(keyword) || (keyword === 'update' && !['for', 'key', 'do'].includes(word(at - 1)));
    if (names && word(at + 1) && word(at + 1) !== 'select') {
      const table = word(at + 1);
      const aliasAt = word(at + 2) === 'as' ? at + 3 : at + 2;
      const alias = word(aliasAt);
      const mention = { table, name: alias && !NOT_AN_ALIAS.has(alias) ? alias : table, confined: false };
      scope.mentions.push(mention);
      all.push(mention);
      continue;
    }

    if (keyword === 'store_id' && conditions.has(scope)) {
      const by = tokens[at - 1] === '.' ? word(at - 2) : null;
      // On the right of a comparison it was met on the left already.
      const before = tokens[at - (by === null ? 1 : 3)];
      if (before === '=') continue;
      const operator = tokens[at + 1]?.toLowerCase();
      if (operator !== '=' && operator !== '<=>' && operator !== 'in') continue;
      const other = operator !== 'in' && tokens[at + 3] === '.' && word(at + 4) === 'store_id' ? word(at + 2) : null;
      scope.named.push({ by, with: other });
    }
  }

  const find = (from: Scope, name: string | null): Mention | null => {
    // A bare column is one of the tables right here.
    if (name === null) return from.mentions.length === 1 ? from.mentions[0]! : null;
    for (let look: Scope | null = from; look; look = look.outer) {
      const found = look.mentions.find((mention) => mention.name === name);
      if (found) return found;
    }
    return null;
  };

  const linked: [Mention, Mention][] = [];
  for (const each of scopes) {
    for (const { by, with: other } of each.named) {
      const mention = find(each, by);
      if (!mention) continue;
      if (other === null) mention.confined = true;
      else {
        const another = find(each, other);
        if (another) linked.push([mention, another]);
      }
    }
  }
  // Compared with one that is confined, a table is as well.
  for (let changed = true; changed; ) {
    changed = false;
    for (const [one, other] of linked) {
      if (one.confined === other.confined) continue;
      one.confined = true;
      other.confined = true;
      changed = true;
    }
  }
  return all;
}
