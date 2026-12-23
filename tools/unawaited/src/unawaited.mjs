/**
 * Tooling · unawaited/src/unawaited.mjs
 * Finds a promise nobody waits for, where the compiler says nothing.
 *
 * `{ ...check(values) }` and `check(values);` both compile when `check` becomes
 * async. The first stores nothing of what it was given, the second stores it
 * unchecked, and neither fails: the refusal arrives after the save.
 * Layer: tooling.
 */

import { join, relative } from 'node:path';

import ts from 'typescript';

/** What may stand around a call that answers later. */
const through = (node) =>
  ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) ||
  ts.isSatisfiesExpression(node) || ts.isConditionalExpression(node);

const nameOf = (call) =>
  ts.isPropertyAccessExpression(call.expression) ? call.expression.name.text
    : ts.isIdentifier(call.expression) ? call.expression.text : null;

/**
 * Every promise in `files` that is dropped or spread, and every call of a
 * function in `always` that is neither awaited nor returned.
 */
export function unawaitedIn(program, { root, inFolder, always = [] }) {
  const checker = program.getTypeChecker();
  const found = [];

  for (const source of program.getSourceFiles()) {
    const file = relative(root, source.fileName);
    if (source.isDeclarationFile || !inFolder(file)) continue;
    const say = (node, why) => {
      const { line } = source.getLineAndCharacterOfPosition(node.getStart());
      found.push(`${file}:${line + 1} ${why}: ${node.getText().replace(/\s+/g, ' ').slice(0, 90)}`);
    };
    const isPromise = (node) => {
      const type = checker.getTypeAtLocation(node);
      const parts = type.isUnion() ? type.types : [type];
      return parts.some((part) => ['Promise', 'PromiseLike'].includes(part.getSymbol()?.getName()));
    };
    const visit = (node) => {
      if (ts.isExpressionStatement(node)) {
        const { expression } = node;
        const handled = ts.isCallExpression(expression) && nameOf(expression) === 'catch';
        if (!handled && ts.isCallExpression(expression) && isPromise(expression)) say(expression, 'dropped');
      }
      if ((ts.isSpreadAssignment(node) || ts.isSpreadElement(node)) && isPromise(node.expression)) {
        say(node.expression, 'spread');
      }
      if (ts.isCallExpression(node) && always.includes(nameOf(node))) {
        let at = node.parent;
        while (through(at)) at = at.parent;
        if (!ts.isAwaitExpression(at) && !ts.isReturnStatement(at) && !ts.isArrowFunction(at)) say(node, 'not awaited');
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return found;
}

/** The API as it is compiled. */
export function apiProgram(root) {
  const config = join(root, 'apps/api/tsconfig.json');
  const { options, fileNames } = ts.parseJsonConfigFileContent(
    ts.readConfigFile(config, ts.sys.readFile).config, ts.sys, join(root, 'apps/api'),
  );
  return ts.createProgram(fileNames, { ...options, noEmit: true });
}
