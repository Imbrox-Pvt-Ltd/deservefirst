/**
 * Core · tests/schema-builder.test.mjs
 * The schema the manifests describe, held against the migrations production
 * runs. Development builds from one and production from the other.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { manifestsOf, syntheticResource } from '../../../tools/platform-cli/src/manifests.mjs';
import { buildEntityDdl, buildToolkitDdl } from '../dist/core/database/schema-builder.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { ROOT } from './stack.mjs';

const ddlFor = (dialect) =>
  manifestsOf(ROOT).flatMap((manifest) =>
    (manifest.entities ?? []).flatMap((entity) => [
      buildEntityDdl(
        dialect, entity,
        (manifest.resources ?? []).find((item) => item.entity === entity.name) ?? syntheticResource(entity),
      ),
      ...buildToolkitDdl(dialect, entity),
    ]));

test('an index a migration adds is one the manifests declare', () => {
  const declared = new Set(ddlFor(mysqlDialect).flatMap((ddl) => ddl.indexes.map((index) => index.name)));
  const migrations = readdirSync(join(ROOT, 'migrations'))
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(ROOT, 'migrations', name), 'utf8'))
    .join('\n');
  const added = [...migrations.matchAll(/^\s*(?:CREATE (?:UNIQUE )?INDEX|(?:UNIQUE )?KEY)\s+`?(\w+)`?/gim)].map((m) => m[1]);
  assert.ok(added.length > 100, 'the migrations were read');
  assert.deepEqual(added.filter((name) => !declared.has(name)), []);
});

test('a declared index starts with the tenant and refuses a column that is not there', () => {
  const entity = { name: 'Row', tableName: 'rows', indexes: [{ name: 'kind', fields: ['kindOf'] }] };
  const fields = [{ name: 'kindOf', type: 'string' }];
  const { indexes } = buildEntityDdl(mysqlDialect, entity, syntheticResource({ ...entity, fields }));
  assert.equal(indexes.at(-1).sql, 'CREATE INDEX idx_rows_kind ON `rows` (`store_id`, `kind_of`)');
  assert.throws(() => buildEntityDdl(mysqlDialect, entity, syntheticResource({ ...entity, fields: [] })), /kind_of/);
});
