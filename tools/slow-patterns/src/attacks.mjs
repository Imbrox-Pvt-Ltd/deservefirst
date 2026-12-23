/**
 * Slow patterns · attacks.mjs
 * Texts built to make one regular expression do as much work as it can.
 *
 * A pattern is slow when a long run of something can be read in more than one
 * way, or be begun again from every character of it. What that something is can
 * be read off the pattern: its own characters, and the pieces it is made of.
 * So each text is a piece of the pattern repeated, after what leads up to that
 * piece, with an end that makes the match fail.
 *
 * The parser knows the syntax this repository uses. What it does not know it
 * skips, which costs an attack and never an error.
 * Layer: tooling (pure).
 */

const POOL = [...'aAfzZ019 \n\t-_.,"\'<>/=&;:@{}%()|\\#?+*!~$[]^`é\u00a0\u{1f600}\u0000'];

/** A tree of `{ type, ... }`: seq, word, alt, atom (one character), repeat, look, empty. */
function parse(source, flags) {
  let at = 0;
  const groups = [];
  const peek = () => source[at];

  const alternatives = () => {
    const branches = [sequence()];
    while (peek() === '|') { at++; branches.push(sequence()); }
    return branches.length === 1 ? branches[0] : { type: 'alt', branches };
  };

  /** Letters that stand for themselves, side by side, are one word. */
  const worded = (items) => items.reduce((kept, item) => {
    const last = kept.at(-1);
    const plain = item.type === 'atom' && /^\\?[^]$/.test(item.text) && !/^(?:\.|\\[dDwWsS])$/.test(item.text);
    if (plain && last?.type === 'word') last.items.push(item);
    else kept.push(plain ? { type: 'word', items: [item] } : item);
    return kept;
  }, []);

  const sequence = () => {
    const items = [];
    while (at < source.length && peek() !== '|' && peek() !== ')') {
      const item = quantified(term());
      if (item.type !== 'empty') items.push(item);
    }
    return { type: 'seq', items: worded(items) };
  };

  const quantified = (item) => {
    const found = /^(?:([*+?])|\{(\d+)(,?)(\d*)\})\??/.exec(source.slice(at, at + 24));
    if (!found) return item;
    at += found[0].length;
    const [min, max] = found[1]
      ? { '*': [0, Infinity], '+': [1, Infinity], '?': [0, 1] }[found[1]]
      : [Number(found[2]), found[3] ? (found[4] ? Number(found[4]) : Infinity) : Number(found[2])];
    return { type: 'repeat', item, min, max };
  };

  const atom = (text) => {
    let test;
    try { test = new RegExp(`^(?:${text})$`, flags.replace(/[gymd]/g, '')); } catch { return { type: 'empty' }; }
    return { type: 'atom', text, chars: new Set(POOL.concat(literalsOf(text)).filter((char) => test.test(char))) };
  };

  const term = () => {
    const char = source[at++];
    if (char === '(') {
      const kind = /^\?(?::|=|!|<=|<!|<[A-Za-z_$][\w$]*>)/.exec(source.slice(at, at + 64))?.[0] ?? '';
      at += kind.length;
      const inside = alternatives();
      at++;
      if (kind === '?!' || kind === '?<!') return { type: 'look', inside, negative: true };
      if (kind === '?=' || kind === '?<=') return { type: 'look', inside };
      if (kind !== '?:') groups.push(inside);
      return inside;
    }
    if (char === '[') {
      const from = at - 1;
      while (at < source.length && peek() !== ']') at += peek() === '\\' ? 2 : 1;
      at++;
      return atom(source.slice(from, at));
    }
    if (char === '^' || char === '$') return { type: 'empty' };
    if (char === '\\') {
      const escape = /^(?:u\{[^}]*\}|u[\da-fA-F]{4}|x[\da-fA-F]{2}|[pP]\{[^}]*\}|c[A-Za-z]|k<[^>]*>|[1-9]\d*|[^])/.exec(source.slice(at, at + 40))?.[0] ?? '';
      at += escape.length;
      if (escape === 'b' || escape === 'B') return { type: 'empty' };
      if (/^[1-9]/.test(escape)) return groups[Number(escape) - 1] ?? { type: 'empty' };
      if (escape.startsWith('k<')) return groups[0] ?? { type: 'empty' };
      return atom(`\\${escape}`);
    }
    return atom(char === '/' ? '\\/' : char);
  };

  return alternatives();
}

/** Characters a class or an escape names, which the pool may not have. */
function literalsOf(text) {
  const plain = text.replace(/\\u\{([\da-f]+)\}|\\u([\da-f]{4})|\\x([\da-f]{2})/gi, (_, a, b, c) =>
    String.fromCodePoint(Number.parseInt(a ?? b ?? c, 16)));
  return [...plain].filter((char) => char !== '\\');
}

const atomsOf = (node) =>
  node.type === 'atom' ? [node]
    : node.type === 'repeat' ? atomsOf(node.item)
      : node.type === 'look' ? atomsOf(node.inside)
        : (node.items ?? node.branches ?? []).flatMap(atomsOf);

/** The shortest interesting text a node matches: optional things are present. */
function sample(node, best) {
  switch (node.type) {
    case 'atom': return best(node);
    case 'repeat': return sample(node.item, best).repeat(Math.max(1, Math.min(node.min, 64)));
    case 'word':
    case 'seq': return node.items.map((item) => sample(item, best)).join('');
    case 'alt': return sample(node.branches[0], best);
    default: return '';
  }
}

/** Every `{ before, again }` the shape of the pattern suggests. */
function piecesOf(tree, best) {
  const found = [];
  const visit = (node, before) => {
    if (node.type === 'alt') {
      for (const branch of node.branches) { found.push({ before, again: sample(branch, best) }); visit(branch, before); }
    } else if (node.type === 'repeat') {
      found.push({ before, again: sample(node.item, best) });
      visit(node.item, before);
    } else if (node.type === 'look') visit(node.inside, before);
    else if (node.type === 'seq') {
      const parts = node.items.map((item) => sample(item, best));
      node.items.forEach((item, index) => {
        const lead = before + parts.slice(0, index).join('');
        for (let end = index + 1; end <= Math.min(parts.length, index + 6); end++) {
          found.push({ before: lead, again: parts.slice(index, end).join('') });
        }
        visit(item, lead);
      });
      found.push({ before, again: parts.join('') });
    }
  };
  visit(tree, '');
  return found;
}

/**
 * Attacks on a pattern, as `{ before, again, after }`. The text is `again`
 * repeated to whatever length is asked for.
 */
export function attacksOn(source, flags = '') {
  const tree = parse(source, flags);
  const atoms = atomsOf(tree);

  // Characters every atom treats alike are one character, as far as cost goes.
  const kinds = new Map();
  for (const char of new Set([...atoms.flatMap(({ chars }) => [...chars]), ...POOL])) {
    const kind = atoms.map(({ chars }) => (chars.has(char) ? 1 : 0)).join('');
    if (!kinds.has(kind)) kinds.set(kind, char);
  }
  const popular = [...kinds].sort((a, b) => count(b[0]) - count(a[0])).map(([, char]) => char);
  const outsider = kinds.get('0'.repeat(atoms.length)) ?? '\u0000';
  const most = (atom) => popular.find((char) => atom.chars.has(char)) ?? '';
  const least = (atom) => popular.findLast((char) => atom.chars.has(char)) ?? '';

  const pieces = [...piecesOf(tree, most), ...piecesOf(tree, least)];
  const heads = [...new Set(['', ...pieces.map(({ before }) => before)])].slice(0, 12);
  const few = popular.slice(0, 10);
  for (const char of popular.slice(0, 16)) for (const before of heads) pieces.push({ before, again: char });
  for (const one of few) for (const two of few) if (one !== two) pieces.push({ before: '', again: one + two });

  const seen = new Set();
  const attacks = [];
  for (const { before, again } of pieces) {
    if (!again) continue;
    for (const after of [outsider, '']) {
      const key = `${before}\u0001${again}\u0001${after}`;
      if (seen.has(key)) continue;
      seen.add(key);
      attacks.push({ before, again, after });
    }
  }
  return attacks;
}

const count = (kind) => kind.split('1').length;

export const textOf = ({ before, again, after }, length) =>
  before + again.repeat(Math.max(1, Math.floor(length / again.length))) + after;
