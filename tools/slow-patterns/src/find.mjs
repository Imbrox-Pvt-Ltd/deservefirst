/**
 * Slow patterns · find.mjs
 * Every regular expression written in the code, and where.
 *
 * Read from the syntax tree: a text search takes a division for a pattern and
 * misses one that spans a line.
 *
 * A comment beside a pattern may say why it is kept (`slow-pattern: ...`), or
 * whose text it is put together from (`pattern-from: ...`). Beside means in the
 * same statement, or in the comment right above it.
 * Layer: tooling.
 */

import { readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';

const ts = createRequire(import.meta.url)('typescript');

const SKIPPED = new Set(['node_modules', 'dist', '.next', 'tests', 'public']);

function* filesIn(folder) {
  for (const entry of readdirSync(folder, { withFileTypes: true })) {
    if (SKIPPED.has(entry.name)) continue;
    const path = join(folder, entry.name);
    if (entry.isDirectory()) yield* filesIn(path);
    else if (/\.(tsx?|mjs|cjs)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) yield path;
  }
}

/** What the comments say from where the statement's own comment begins to the end of the pattern's line. */
function noteFor(node, tree, lines) {
  let owner = node;
  while (owner.parent && !ts.isStatement(owner) && !ts.isPropertyAssignment(owner) && !ts.isClassElement(owner)) owner = owner.parent;
  const lineOf = (position) => tree.getLineAndCharacterOfPosition(position).line;
  let first = lineOf(owner.getStart(tree));
  while (first > 0 && /^\s*(?:\/\/|\/?\*)/.test(lines[first - 1])) first -= 1;
  const said = lines.slice(first, lineOf(node.getEnd()) + 1).join(' ').replace(/\s(?:\/\/|\*)\s/g, ' ').replace(/\s+/g, ' ');
  const [, kind, words] = /\b(slow-pattern|pattern-from): ([^\n]*)/.exec(said) ?? [];
  return kind ? { kind, words } : null;
}

/** `{ file, line, source, flags, note }`, or `{ file, line, built, note }` for one put together while running. */
export function patternsIn(root, folders) {
  const found = [];
  for (const folder of folders) {
    for (const path of filesIn(join(root, folder))) {
      const text = readFileSync(path, 'utf8');
      const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
      const lines = text.split('\n');
      const at = (node) => ({
        note: noteFor(node, tree, lines),
        file: relative(root, path),
        line: tree.getLineAndCharacterOfPosition(node.getStart(tree)).line + 1,
      });
      const visit = (node) => {
        if (ts.isRegularExpressionLiteral(node)) {
          const end = node.text.lastIndexOf('/');
          found.push({ ...at(node), source: node.text.slice(1, end), flags: node.text.slice(end + 1) });
        } else if ((ts.isNewExpression(node) || ts.isCallExpression(node)) && node.expression.getText(tree) === 'RegExp') {
          const [source, flags] = node.arguments ?? [];
          if (source && ts.isStringLiteralLike(source) && (!flags || ts.isStringLiteralLike(flags))) {
            found.push({ ...at(node), source: source.text, flags: flags?.text ?? '' });
          } else found.push({ ...at(node), built: node.getText(tree).replace(/\s+/g, ' ') });
          for (const argument of node.arguments ?? []) ts.forEachChild(argument, visit);
          return;
        }
        // The same thing by another name, or inside a script that is run from a string.
        const hidden =
          (ts.isIdentifier(node) && node.text === 'RegExp' && !ts.isTypeReferenceNode(node.parent) &&
            !(ts.isBinaryExpression(node.parent) && node.parent.operatorToken.kind === ts.SyntaxKind.InstanceOfKeyword)) ||
          (ts.isStringLiteralLike(node) && /\bnew RegExp\(/.test(node.text));
        if (hidden) found.push({ ...at(node), built: node.parent.getText(tree).replace(/\s+/g, ' ') });
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
  }
  return found;
}
