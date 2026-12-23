/**
 * Contracts · tests/no-declaration-beside-source.test.mjs
 * A `.d.ts` next to the `.ts` it describes is a second copy of a type, and the
 * copy is the one that goes stale (B82-012). Eleven such files sat in this
 * package's `src/` from Phase 0 until they were deleted; deleting them once is
 * not a law. These pin the fitness rule that is.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

import { noDeclarationBesideSource } from '../../../tools/fitness/src/structure.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CONTRACTS_SRC = join(HERE, '../src');
const REPO_ROOT = join(HERE, '../../..');

const withTree = (build) => {
  const root = mkdtempSync(join(tmpdir(), 'df-decl-'));
  try {
    build(root);
    return noDeclarationBesideSource.run([], root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('contracts source holds no declaration beside the type it describes', () => {
  const names = readdirSync(CONTRACTS_SRC);
  const stale = names.filter((name) => name.endsWith('.d.ts'));
  assert.deepEqual(stale, [], `stale declarations in contracts src: ${stale.join(', ')}`);
});

test('the live tree currently satisfies the rule, including next-env.d.ts and dist/', () => {
  const violations = noDeclarationBesideSource.run([], REPO_ROOT);
  assert.deepEqual(
    violations,
    [],
    violations.map((item) => `${item.file}: ${item.message}`).join('\n'),
  );
});

test('a .d.ts beside its .ts is a violation, named with the sibling', () => {
  const violations = withTree((root) => {
    mkdirSync(join(root, 'packages/contracts/src'), { recursive: true });
    writeFileSync(join(root, 'packages/contracts/src/module-manifest.ts'), 'export type X = 1;\n');
    writeFileSync(join(root, 'packages/contracts/src/module-manifest.d.ts'), 'export type X = 1;\n');
  });

  assert.equal(violations.length, 1);
  assert.equal(violations[0].file, 'packages/contracts/src/module-manifest.d.ts');
  assert.equal(violations[0].rule, 'no-declaration-beside-source');
  assert.match(violations[0].message, /sits beside module-manifest\.ts/);
  assert.match(violations[0].message, /B82-012/);
});

test('a .d.ts beside a .tsx is caught the same way', () => {
  const violations = withTree((root) => {
    mkdirSync(join(root, 'packages/ui/src'), { recursive: true });
    writeFileSync(join(root, 'packages/ui/src/Button.tsx'), 'export const Button = 1;\n');
    writeFileSync(join(root, 'packages/ui/src/Button.d.ts'), 'export declare const Button: 1;\n');
  });

  assert.equal(violations.length, 1);
  assert.match(violations[0].message, /sits beside Button\.tsx/);
});

test('an ambient declaration with no sibling source is left alone', () => {
  const violations = withTree((root) => {
    mkdirSync(join(root, 'apps/web'), { recursive: true });
    writeFileSync(join(root, 'apps/web/next-env.d.ts'), '/// <reference types="next" />\n');
  });

  assert.deepEqual(violations, []);
});

test('declarations tsc emits into dist/ are not a second copy of source', () => {
  const violations = withTree((root) => {
    mkdirSync(join(root, 'packages/contracts/src'), { recursive: true });
    mkdirSync(join(root, 'packages/contracts/dist'), { recursive: true });
    writeFileSync(join(root, 'packages/contracts/src/money.ts'), 'export type Money = 1;\n');
    writeFileSync(join(root, 'packages/contracts/dist/money.d.ts'), 'export type Money = 1;\n');
    writeFileSync(join(root, 'packages/contracts/dist/money.ts'), 'export type Money = 1;\n');
  });

  assert.deepEqual(violations, []);
});

test('a declaration under node_modules is somebody else\'s package', () => {
  const violations = withTree((root) => {
    mkdirSync(join(root, 'node_modules/left-pad'), { recursive: true });
    writeFileSync(join(root, 'node_modules/left-pad/index.ts'), 'export {};\n');
    writeFileSync(join(root, 'node_modules/left-pad/index.d.ts'), 'export {};\n');
  });

  assert.deepEqual(violations, []);
});
