/**
 * Slow patterns · find.mjs
 * Every regular expression written in the code, and where.
 *
 * Read from the syntax tree: a text search takes a division for a pattern and
 * misses one that spans a line.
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

/** `{ file, line, source, flags }`, or `{ file, line, built }` for one put together while running. */
export function patternsIn(root, folders) {
  const found = [];
  for (const folder of folders) {
    for (const path of filesIn(join(root, folder))) {
      const text = readFileSync(path, 'utf8');
      const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
      const at = (node) => ({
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
        }
        ts.forEachChild(node, visit);
      };
      visit(tree);
    }
  }
  return found;
}
