/**
 * Platform CLI · gen-entity.mjs
 * `platform gen:entity <mod> <Entity>` — the Entity Toolkit wired by declaration
 * (§12.1, §18.1).
 *
 * `module:new` told every author to run this, and the Module Author Guide and
 * §18.1 both name it as the golden path. Running it printed
 * `Unknown command "gen:entity"`. A fake affordance in the tool whose job is
 * to forbid them — the same shape as `platform routes` before it existed.
 *
 * The toolkit is declaration-driven: an entity is wired when the manifest
 * declares it, because that is what `db:sync`, the generic read surface and
 * the satellite tables all read. Generating a GraphQL type or a List screen
 * here would invent a second source of truth the runtime does not load.
 * Screens stay with the author: a declared list route with no page is a 404,
 * and `screen-destinations` is right to refuse it.
 * Layer: tooling.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const ENTITY_NAME = /^[A-Z][A-Za-z0-9]*$/;

const snake = (value) => value.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();

const kebab = (value) => snake(value).replace(/_/g, '-');

const pluralSnake = (value) => {
  const base = snake(value);
  if (base.endsWith('s')) return base;
  if (base.endsWith('y') && !/[aeiou]y$/.test(base)) return `${base.slice(0, -1)}ies`;
  return `${base}s`;
};

const title = (value) =>
  value
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/^./, (letter) => letter.toUpperCase());

/**
 * Matching `]` for a `[`, skipping strings and comments so a bracket in a
 * field description cannot close the array early.
 */
function matchingBracket(text, openIndex) {
  let depth = 0;
  let quote = null;
  for (let i = openIndex; i < text.length; i += 1) {
    const ch = text[i];
    const next = text[i + 1];

    if (quote) {
      if (ch === '\\') {
        i += 1;
        continue;
      }
      if (ch === quote) quote = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      quote = ch;
      continue;
    }
    if (ch === '/' && next === '/') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end;
      continue;
    }
    if (ch === '/' && next === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (ch === '[') depth += 1;
    else if (ch === ']') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  throw new Error('manifest has an unclosed array');
}

function manifestExportIndex(text) {
  const at = text.search(/\nexport const /);
  if (at === -1) throw new Error('manifest has no exported const');
  return at;
}

/**
 * Arrays on the module manifest, not on a resource declared above it.
 *
 * A generated resource carries `permissions: { read, write }`. Searching the
 * whole file for `permissions:` finds that first and writes the entity into
 * the resource — a manifest that typechecks as a resource and loads as a
 * module with nothing declared.
 */
function findKeyArray(text, key) {
  const from = manifestExportIndex(text);
  const match = new RegExp(`\\b${key}:\\s*\\[`).exec(text.slice(from));
  if (!match) return null;
  const open = from + match.index + match[0].length - 1;
  const close = matchingBracket(text, open);
  return { open, close, inner: text.slice(open + 1, close) };
}

function ensureImport(text) {
  if (/\bResourceDefinition\b/.test(text)) return text;
  if (/import type \{([^}]+)\} from '@deservefirst\/contracts'/.test(text)) {
    return text.replace(
      /import type \{([^}]+)\} from '@deservefirst\/contracts'/,
      (_, names) => `import type {${names.replace(/\s+$/, '')}, ResourceDefinition } from '@deservefirst/contracts'`,
    );
  }
  if (/import \{([^}]+)\} from '@deservefirst\/contracts'/.test(text)) {
    return text.replace(
      /import \{([^}]+)\} from '@deservefirst\/contracts'/,
      (_, names) => `import {${names.replace(/\s+$/, '')}, type ResourceDefinition } from '@deservefirst/contracts'`,
    );
  }
  return `import type { ResourceDefinition } from '@deservefirst/contracts';\n${text}`;
}

function ensureCapabilities(text, needed) {
  const found = findKeyArray(text, 'capabilities');
  if (!found) {
    throw new Error('manifest has no capabilities array — declare the module before generating an entity');
  }
  const current = [...found.inner.matchAll(/'([^']+)'/g)].map((match) => match[1]);
  const missing = needed.filter((cap) => !current.includes(cap));
  if (missing.length === 0) return text;
  const next = [...current, ...missing].map((cap) => `'${cap}'`).join(', ');
  return `${text.slice(0, found.open + 1)}${next}${text.slice(found.close)}`;
}

function appendToArray(text, key, item, insertBeforeKeys) {
  const found = findKeyArray(text, key);
  if (found) {
    const trimmed = found.inner.replace(/,?\s*$/, '');
    const insertion =
      trimmed.trim().length === 0 ? `\n    ${item},\n  ` : `${trimmed},\n    ${item},\n  `;
    return `${text.slice(0, found.open + 1)}${insertion}${text.slice(found.close)}`;
  }

  const block = `  ${key}: [\n    ${item},\n  ],\n\n`;
  const from = manifestExportIndex(text);
  const body = text.slice(from);
  for (const before of insertBeforeKeys) {
    const at = body.search(new RegExp(`\\n  ${before}:`));
    if (at !== -1) return `${text.slice(0, from + at + 1)}${block}${text.slice(from + at + 1)}`;
  }

  const close = text.lastIndexOf('};');
  if (close === -1) throw new Error('manifest has no closing declaration');
  return `${text.slice(0, close)}${block}${text.slice(close)}`;
}

function permissionPair(manifestText, moduleId) {
  const keys = [...manifestText.matchAll(/key:\s*'([^']+)'/g)].map((match) => match[1]);
  const read = keys.find((key) => key === `${moduleId}.read`) ?? keys.find((key) => key.endsWith('.read'));
  const write =
    keys.find((key) => key === `${moduleId}.write`) ??
    keys.find((key) => key === `${moduleId}.manage`) ??
    keys.find((key) => key.endsWith('.write') || key.endsWith('.manage'));
  if (!read || !write) {
    throw new Error(
      `module "${moduleId}" declares no read/write permissions — add them to the manifest before generating an entity`,
    );
  }
  return { read, write };
}

function resourceConst(entity, permissions) {
  const varName = `${entity.charAt(0).toLowerCase()}${entity.slice(1)}Resource`;
  const table = pluralSnake(entity);
  const label = title(entity);
  return {
    varName,
    table,
    source: `const ${varName}: ResourceDefinition = {
  name: '${entity}',
  entity: '${entity}',
  pluralName: '${label}s',
  urlSegment: '${table}',
  fields: [
    { name: 'id', type: 'id' },
    { name: 'title', type: 'string', required: true, sortable: true, searchable: true, writable: true },
    { name: 'createdAt', type: 'datetime', sortable: true },
    { name: 'updatedAt', type: 'datetime', sortable: true },
  ],
  /**
   * REST on, GraphQL off until the author decides the public schema should
   * carry this type. The generic read surface serves list and get from this
   * declaration alone; writes stay with the module (§13.1).
   */
  api: { graphql: false, rest: true, visibility: 'private' },
  /**
   * Screens stay empty on purpose. A list screen with no route is unreachable,
   * and a route with no page is a 404 — both fail \`platform check\`. Declare
   * the screens when the admin page exists.
   */
  screens: [],
  permissions: { read: '${permissions.read}', write: '${permissions.write}' },
};`,
  };
}

function entityLiteral(entity, table) {
  return `{
      name: '${entity}',
      tableName: '${table}',
      scope: 'store',
    }`;
}

function domainSource(moduleId, entity) {
  const label = title(moduleId);
  return `/**
 * ${label} · domain/${kebab(entity)}.ts
 * The ${entity} entity. Pure — no I/O, no framework, no transport. Fields
 * beyond identity belong here as the author adds them; the manifest is what
 * the platform reads to build the table, the toolkit satellites and the
 * generic read surface (§12.1, §31.2).
 * Layer: domain (pure).
 */

export interface ${entity} {
  readonly id: string;
  readonly handle: string | null;
  readonly title: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}
`;
}

function reexportDomain(indexText, entity) {
  const line = `export type { ${entity} } from './${kebab(entity)}.js';`;
  if (indexText.includes(line) || indexText.includes(`from './${kebab(entity)}.js'`)) return indexText;
  if (/export \{\};?\s*$/.test(indexText.trim())) {
    return indexText.replace(/export \{\};?\s*$/, `${line}\n`);
  }
  return `${indexText.replace(/\s*$/, '')}\n${line}\n`;
}

/**
 * Wire one entity into an existing module.
 *
 * Writes the domain type and patches the manifest. Does not touch
 * composition-root, describe.ts or apps/web — those are registration and
 * screens, and inventing them here would hide the remaining work.
 */
export function generateEntity(root, moduleId, entityName) {
  if (!moduleId || !/^[a-z][a-z0-9-]*$/.test(moduleId)) {
    throw new Error('gen:entity needs a lower-kebab-case module name, e.g. `platform gen:entity catalog Product`');
  }
  if (!entityName || !ENTITY_NAME.test(entityName)) {
    throw new Error('gen:entity needs a PascalCase entity name, e.g. `platform gen:entity catalog Product`');
  }

  const moduleDir = join(root, 'apps/api/src/modules', moduleId);
  if (!existsSync(moduleDir)) {
    throw new Error(`No module "${moduleId}" at apps/api/src/modules/${moduleId} — run \`platform module:new ${moduleId}\` first`);
  }

  const manifestPath = join(moduleDir, `${moduleId}.manifest.ts`);
  if (!existsSync(manifestPath)) {
    throw new Error(`Module "${moduleId}" has no ${moduleId}.manifest.ts`);
  }

  const domainFile = join(moduleDir, 'domain', `${kebab(entityName)}.ts`);
  if (existsSync(domainFile)) {
    throw new Error(`Entity "${entityName}" already has ${domainFile.slice(root.length + 1)}`);
  }

  let manifest = readFileSync(manifestPath, 'utf8');
  if (new RegExp(`name:\\s*'${entityName}'`).test(manifest)) {
    throw new Error(`Entity "${entityName}" is already declared in ${moduleId}.manifest.ts`);
  }

  const permissions = permissionPair(manifest, moduleId);
  const resource = resourceConst(entityName, permissions);

  manifest = ensureImport(manifest);
  manifest = ensureCapabilities(manifest, ['entities', 'resources']);

  const resourceBlock = `${resource.source}\n\n`;
  const exportAt = manifestExportIndex(manifest);
  manifest = `${manifest.slice(0, exportAt + 1)}${resourceBlock}${manifest.slice(exportAt + 1)}`;

  manifest = appendToArray(manifest, 'entities', entityLiteral(entityName, resource.table), [
    'resources',
    'routes',
    'navigation',
    'permissions',
    'lifecycle',
  ]);
  manifest = appendToArray(manifest, 'resources', resource.varName, [
    'routes',
    'navigation',
    'permissions',
    'lifecycle',
  ]);

  mkdirSync(join(moduleDir, 'domain'), { recursive: true });
  writeFileSync(domainFile, domainSource(moduleId, entityName), 'utf8');
  writeFileSync(manifestPath, manifest, 'utf8');

  const indexPath = join(moduleDir, 'domain', 'index.ts');
  if (existsSync(indexPath)) {
    writeFileSync(indexPath, reexportDomain(readFileSync(indexPath, 'utf8'), entityName), 'utf8');
  }

  return {
    moduleId,
    entity: entityName,
    table: resource.table,
    files: [
      `apps/api/src/modules/${moduleId}/domain/${kebab(entityName)}.ts`,
      `apps/api/src/modules/${moduleId}/${moduleId}.manifest.ts`,
      `apps/api/src/modules/${moduleId}/domain/index.ts`,
    ],
  };
}

export { pluralSnake };
