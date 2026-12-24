/**
 * apps/api · tests/own-postgres.mjs
 * Tables of the manifests in a Postgres schema that belongs to one suite.
 *
 * Runs when DF_TEST_PG_DATABASE names a database it may write to. Every
 * statement is a `psql` of its own, so a transaction undoes nothing here; the
 * MySQL suites hold the code to that. Not a `*.test.mjs` file, so the runner
 * does not collect it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

import { buildEntityDdl, buildToolkitDdl } from '../dist/core/database/schema-builder.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { platformManifest } from '../dist/core/platform.manifest.js';
import { contentManifest } from '../dist/modules/content/content.manifest.js';
import { filesManifest } from '../dist/modules/files/files.manifest.js';
import { storefrontManifest } from '../dist/storefront/storefront.manifest.js';
import { syntheticResource } from '../../../tools/platform-cli/src/manifests.mjs';
import { skipNote } from './stack.mjs';

const literal = (value) =>
  value === null || value === undefined
    ? 'NULL'
    : typeof value === 'number' || typeof value === 'boolean'
      ? String(value)
      : `'${String(value instanceof Date ? value.toISOString() : value).replaceAll("'", "''")}'`;
const filled = (sql, parameters) => sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]));

export function postgresSchema(name, tables, satellites = []) {
  const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
  const skip = !database && skipNote('Postgres database', 'DF_TEST_PG_DATABASE');

  const psql = (sql) =>
    execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA'], {
      input: `SET client_min_messages = warning; SET TIME ZONE 'UTC'; SET search_path = ${name};\n${sql}`,
      encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
    }).trim();
  const executor = {
    query: async (sql, parameters) =>
      JSON.parse(psql(`SELECT COALESCE(json_agg(q), '[]') FROM (${filled(sql, parameters)}) q;`)),
    execute: async (sql, parameters) => ({ affectedRows: Number(psql(`WITH done AS (${filled(sql, parameters)} RETURNING 1) SELECT count(*) FROM done;`)) }),
    begin: async () => ({ ...executor, commit: async () => {}, rollback: async () => {} }),
  };

  return {
    skip,
    psql,
    executor,
    insert: (table, row) =>
      psql(`INSERT INTO ${table} (${Object.keys(row).map((column) => `"${column}"`).join(', ')}) VALUES (${Object.values(row).map(literal).join(', ')});`),
    create() {
      psql(`DROP SCHEMA IF EXISTS ${name} CASCADE; CREATE SCHEMA ${name};`);
      const entities = [contentManifest, storefrontManifest, filesManifest, platformManifest].flatMap((manifest) => manifest.entities.map((entity) => ({ entity, manifest })));
      const ddls = entities
        .filter(({ entity }) => tables.includes(entity.tableName))
        .map(({ entity, manifest }) => buildEntityDdl(postgresDialect, entity, manifest.resources?.find((resource) => resource.entity === entity.name) ?? syntheticResource(entity)));
      assert.deepEqual(ddls.map(({ table }) => table).sort(), [...tables].sort());
      const beside = entities.flatMap(({ entity }) => buildToolkitDdl(postgresDialect, entity)).filter(({ table }) => satellites.includes(table));
      psql([...ddls, ...beside].flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map((index) => index.sql)]).map((sql) => `${sql};`).join('\n'));
    },
    drop() {
      if (!skip) psql(`DROP SCHEMA IF EXISTS ${name} CASCADE;`);
    },
  };
}
