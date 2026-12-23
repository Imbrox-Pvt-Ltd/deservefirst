/**
 * Platform CLI · tests/gen-entity.test.mjs
 * `platform gen:entity` used to print `Unknown command "gen:entity"` while
 * `module:new` told every author to run it. These pin the command that wires
 * an entity by declaration, and they pin the refusals that keep a second run
 * from silently rewriting the first.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { generateEntity, pluralSnake } from '../src/gen-entity.mjs';
import { moduleFiles } from '../src/scaffold.mjs';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '../bin/platform.mjs');

const withModule = (name, build) => {
  const root = mkdtempSync(join(tmpdir(), 'df-gen-entity-'));
  try {
    const moduleDir = join(root, 'apps/api/src/modules', name);
    for (const [relativePath, contents] of Object.entries(moduleFiles(name))) {
      const target = join(moduleDir, relativePath);
      mkdirSync(dirname(target), { recursive: true });
      writeFileSync(target, contents, 'utf8');
    }
    return build(root, moduleDir);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
};

test('plural table names follow the snake_case the schema builder uses', () => {
  assert.equal(pluralSnake('Widget'), 'widgets');
  assert.equal(pluralSnake('GiftCard'), 'gift_cards');
  assert.equal(pluralSnake('Entity'), 'entities');
});

test('gen:entity writes the domain type and declares the entity on the manifest', () => {
  withModule('demo', (root, moduleDir) => {
    const result = generateEntity(root, 'demo', 'Widget');
    assert.equal(result.table, 'widgets');

    const domain = readFileSync(join(moduleDir, 'domain/widget.ts'), 'utf8');
    assert.match(domain, /export interface Widget/);
    assert.match(domain, /Layer: domain/);

    const manifest = readFileSync(join(moduleDir, 'demo.manifest.ts'), 'utf8');
    assert.match(manifest, /capabilities: \['permissions', 'entities', 'resources'\]/);
    assert.match(manifest, /name: 'Widget'/);
    assert.match(manifest, /tableName: 'widgets'/);
    assert.match(manifest, /const widgetResource: ResourceDefinition/);
    assert.match(manifest, /resources: \[\s*widgetResource,/);
    assert.match(manifest, /read: 'demo\.read'/);
    assert.match(manifest, /write: 'demo\.write'/);
    // Screens stay undeclared until a page exists — a list screen with no
    // route fails route-coherence, and a route with no page is a 404.
    assert.match(manifest, /screens: \[\]/);

    const resource = manifest.slice(
      manifest.indexOf('const widgetResource'),
      manifest.indexOf('export const demoManifest'),
    );
    const declaration = manifest.slice(manifest.indexOf('export const demoManifest'));
    // The resource carries `permissions: { read, write }`. Inserting the
    // entity beside THAT key writes it into the resource and leaves the
    // module declaring nothing.
    assert.doesNotMatch(resource, /\n\s*entities:/);
    assert.match(declaration, /\n\s*entities:/);
    assert.match(declaration, /\n\s*resources:/);
    assert.doesNotMatch(manifest, /,,/);

    const index = readFileSync(join(moduleDir, 'domain/index.ts'), 'utf8');
    assert.match(index, /export type \{ Widget \} from '\.\/widget\.js'/);
  });
});

test('a second entity appends rather than replacing the first', () => {
  withModule('demo', (root, moduleDir) => {
    generateEntity(root, 'demo', 'Widget');
    generateEntity(root, 'demo', 'Gadget');
    const manifest = readFileSync(join(moduleDir, 'demo.manifest.ts'), 'utf8');
    assert.match(manifest, /name: 'Widget'/);
    assert.match(manifest, /name: 'Gadget'/);
    assert.match(manifest, /widgetResource/);
    assert.match(manifest, /gadgetResource/);
    assert.doesNotMatch(manifest, /,,/);
    const declaration = manifest.slice(manifest.indexOf('export const demoManifest'));
    assert.match(declaration, /name: 'Widget'/);
    assert.match(declaration, /name: 'Gadget'/);
  });
});

test('an existing module with entities already declared keeps a single comma between them', () => {
  const root = mkdtempSync(join(tmpdir(), 'df-gen-entity-existing-'));
  try {
    const moduleDir = join(root, 'apps/api/src/modules/discounts');
    mkdirSync(join(moduleDir, 'domain'), { recursive: true });
    writeFileSync(join(moduleDir, 'domain/index.ts'), 'export {};\n', 'utf8');
    writeFileSync(
      join(moduleDir, 'discounts.manifest.ts'),
      readFileSync(join(HERE, '../../../apps/api/src/modules/discounts/discounts.manifest.ts'), 'utf8'),
      'utf8',
    );
    generateEntity(root, 'discounts', 'Coupon');
    const manifest = readFileSync(join(moduleDir, 'discounts.manifest.ts'), 'utf8');
    assert.match(manifest, /name: 'Discount'/);
    assert.match(manifest, /name: 'Coupon'/);
    assert.match(manifest, /couponResource/);
    assert.doesNotMatch(manifest, /,,/);
    const resource = manifest.slice(
      manifest.indexOf('const couponResource'),
      manifest.indexOf('export const discountsManifest'),
    );
    assert.doesNotMatch(resource, /\n\s*entities:/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('generating the same entity twice is refused', () => {
  withModule('demo', (root) => {
    generateEntity(root, 'demo', 'Widget');
    assert.throws(() => generateEntity(root, 'demo', 'Widget'), /already/);
  });
});

test('an unknown module is refused rather than invented', () => {
  withModule('demo', (root) => {
    assert.throws(() => generateEntity(root, 'missing', 'Widget'), /No module "missing"/);
  });
});

test('the CLI recognises gen:entity instead of printing Unknown command', () => {
  const result = spawnSync(process.execPath, [CLI, 'gen:entity'], { encoding: 'utf8' });
  assert.equal(result.status, 1);
  assert.doesNotMatch(result.stderr, /Unknown command "gen:entity"/);
  assert.match(result.stderr, /gen:entity failed/);
  assert.match(result.stderr, /PascalCase|lower-kebab-case|needs a/);
});

test('help lists gen:entity, so the scaffold is not the only place that names it', () => {
  const result = spawnSync(process.execPath, [CLI, '--help'], { encoding: 'utf8' });
  assert.equal(result.status, 0);
  assert.match(result.stdout, /gen:entity/);
});
