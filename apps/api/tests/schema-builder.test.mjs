/**
 * Core · tests/schema-builder.test.mjs
 * The schema the manifests describe, held against the migrations production
 * runs, and against a Postgres that has to accept it.
 *
 * The Postgres half runs when DF_TEST_PG_DATABASE names a database this may
 * write to. It loads everything into a schema of its own and rolls it back.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { manifestsOf, syntheticResource } from '../../../tools/platform-cli/src/manifests.mjs';
import { buildEntityDdl, buildToolkitDdl } from '../dist/core/database/schema-builder.js';
import { mysqlDialect, postgresDialect } from '../dist/core/list-engine/dialect.js';
import { ROOT, skipNote } from './stack.mjs';

const ddlFor = (dialect) =>
  manifestsOf(ROOT).flatMap((manifest) =>
    (manifest.entities ?? []).flatMap((entity) => [
      buildEntityDdl(
        dialect, entity,
        (manifest.resources ?? []).find((item) => item.entity === entity.name) ?? syntheticResource(entity),
      ),
      ...buildToolkitDdl(dialect, entity),
    ]));

test('the migrations and the manifests have the same indexes', () => {
  const declared = new Set(ddlFor(mysqlDialect).flatMap((ddl) => ddl.indexes.map((index) => index.name)));
  const migrations = readdirSync(join(ROOT, 'migrations'))
    .filter((name) => name.endsWith('.sql'))
    .map((name) => readFileSync(join(ROOT, 'migrations', name), 'utf8'))
    .join('\n');
  const added = [...migrations.matchAll(/^\s*(?:CREATE (?:UNIQUE )?INDEX|(?:UNIQUE )?KEY)\s+`?(\w+)`?/gim)].map((m) => m[1]);
  assert.ok(added.length > 100, 'the migrations were read');
  assert.deepEqual(added.filter((name) => !declared.has(name)), [], 'only in a migration');
  assert.deepEqual([...declared].filter((name) => !added.includes(name)), [], 'only in a manifest');
});

test('a declared index starts with the tenant and refuses a column that is not there', () => {
  const entity = { name: 'Row', tableName: 'rows', indexes: [{ name: 'kind', fields: ['kindOf'] }] };
  const fields = [{ name: 'kindOf', type: 'string' }];
  const { indexes } = buildEntityDdl(mysqlDialect, entity, syntheticResource({ ...entity, fields }));
  assert.equal(indexes.at(-1).sql, 'CREATE INDEX idx_rows_kind ON `rows` (`store_id`, `kind_of`)');
  assert.throws(() => buildEntityDdl(mysqlDialect, entity, syntheticResource({ ...entity, fields: [] })), /kind_of/);
});

test('no boolean on Postgres defaults to a number', () => {
  const sql = ddlFor(postgresDialect).map((ddl) => ddl.createTable).join('\n');
  assert.match(sql, /BOOLEAN NOT NULL DEFAULT FALSE/);
  assert.doesNotMatch(sql, /BOOLEAN[^,\n]*DEFAULT [01]\b/);
  assert.match(ddlFor(mysqlDialect).map((ddl) => ddl.createTable).join('\n'), /TINYINT\(1\) NOT NULL DEFAULT 0/);
});

test('Postgres loads the whole schema', (t) => {
  const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
  if (!database) return t.skip(skipNote('Postgres database', 'DF_TEST_PG_DATABASE'));
  const ddls = ddlFor(postgresDialect);
  const psql = (input) =>
    execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA'], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  // One transaction that never commits, so nothing is left whatever happens.
  const answer = psql(
    [
      'SET client_min_messages = warning; BEGIN; CREATE SCHEMA schema_check; SET LOCAL search_path = schema_check;',
      ...ddls.flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map((index) => index.sql)]).map((sql) => `${sql};`),
      "SELECT (SELECT COUNT(*) FROM pg_tables WHERE schemaname = 'schema_check'), (SELECT COUNT(*) FROM pg_indexes WHERE schemaname = 'schema_check');",
      'ROLLBACK;',
    ].join('\n'),
  ).trim();
  const tables = new Set(ddls.map((ddl) => ddl.table)).size;
  // Every table has a primary key of its own beside the indexes declared.
  assert.equal(answer, `${tables}|${tables + ddls.reduce((n, ddl) => n + ddl.indexes.length, 0)}`);
});
