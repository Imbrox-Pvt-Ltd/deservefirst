/**
 * apps/api · tests/content-types-postgres.test.mjs
 * What a visitor may read of content types and entries, on Postgres.
 *
 * MySQL is held to the same by content-types.e2e. The tables here come from the
 * manifest, in a schema of their own that is dropped afterwards. Runs when
 * DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, test } from 'node:test';

import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { Query } from '../dist/core/query/index.js';
import { contentManifest } from '../dist/modules/content/content.manifest.js';
import { entriesOf, entryAt, typeAt, typeNamed } from '../dist/storefront/infrastructure/sql-content-types.js';
import { publishedEntries } from '../dist/storefront/infrastructure/sql-custom-data.js';
import { skipNote } from './stack.mjs';

const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
const skip = !database && skipNote('Postgres database', 'DF_TEST_PG_DATABASE');
const SCHEMA = 'content_types_check';
const TABLES = ['metaobject_definitions', 'metaobject_entries'];

const psql = (sql) =>
  execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA'], {
    input: `SET client_min_messages = warning; SET TIME ZONE 'UTC'; SET search_path = ${SCHEMA};\n${sql}`,
    encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
const literal = (value) =>
  typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : `'${String(value instanceof Date ? value.toISOString() : value).replaceAll("'", "''")}'`;
const executor = {
  query: async (sql, parameters) =>
    JSON.parse(psql(`SELECT COALESCE(json_agg(q), '[]') FROM (${sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]))}) q;`)),
};
const query = new Query(executor, postgresDialect, { storeScopedTables: [] });

const insert = (table, row) =>
  psql(`INSERT INTO ${table} (${Object.keys(row).map((name) => `"${name}"`).join(', ')}) VALUES (${Object.values(row).map((value) => (value === null ? 'NULL' : literal(value))).join(', ')});`);

before(() => {
  if (skip) return;
  psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`);
  const ddls = contentManifest.entities
    .filter(({ tableName }) => TABLES.includes(tableName))
    .map((entity) => buildEntityDdl(postgresDialect, entity, contentManifest.resources.find((resource) => resource.entity === entity.name)));
  assert.deepEqual(ddls.map(({ table }) => table).sort(), TABLES);
  psql(ddls.flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map((index) => index.sql)]).map((sql) => `${sql};`).join('\n'));

  const fields = JSON.stringify([{ key: 'name', name: 'Name', type: 'single_line_text', required: true, description: null }]);
  const type = (id, more) =>
    insert('metaobject_definitions', { id, store_id: 's1', handle: id, type: id, name: id, fields, display_name_key: 'name', ...more });
  type('shown', { has_pages: true, address: 'recipes', on_storefront: true, entry_order: 'name' });
  type('kept', { has_pages: true, address: 'kept', on_storefront: false });
  type('older', { on_storefront: null });
  const entry = (id, definition, status, published, more = {}) =>
    insert('metaobject_entries', {
      id, store_id: 's1', definition_id: definition, handle: id, values: JSON.stringify({ name: id }),
      display_name: id, status, published_at: published, ...more,
    });
  entry('a', 'shown', 'published', '2026-02-01');
  entry('b', 'shown', 'published', '2026-01-01');
  entry('planned', 'shown', 'published', '2099-01-01');
  entry('draft', 'shown', 'draft', null);
  entry('gone', 'shown', 'published', '2026-01-01', { deleted_at: '2026-03-01' });
  entry('private', 'kept', 'published', '2026-01-01');
  entry('undated', 'older', 'published', null);
});

after(() => {
  if (!skip) psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`);
});

test('Postgres answers with what is published, due and open to themes', { skip }, async () => {
  const type = await typeAt(query, 's1', 'recipes');
  assert.deepEqual([type.id, type.settings.order], ['shown', 'name']);
  assert.equal(await typeAt(query, 's2', 'recipes'), null);
  assert.equal(await typeAt(query, 's1', 'kept'), null);
  assert.equal(await typeNamed(query, 's1', 'kept'), null);
  assert.equal((await typeNamed(query, 's1', 'older')).settings.hasPages, false);

  const list = async (order) => (await entriesOf(query, 's1', 'shown', { order, limit: 5, offset: 0 })).entries.map(({ id }) => id);
  assert.deepEqual([await list('name'), await list('oldest'), await list('newest')], [['a', 'b'], ['b', 'a'], ['a', 'b']]);
  assert.equal((await entriesOf(query, 's1', 'shown', { order: 'name', limit: 1, offset: 0 })).total, 2);
  assert.equal((await entryAt(query, 's1', 'shown', 'a')).name, 'a');
  assert.equal(await entryAt(query, 's1', 'shown', 'planned'), null);

  const all = ['a', 'b', 'planned', 'draft', 'gone', 'private', 'undated'];
  assert.deepEqual((await publishedEntries(query, 's1', all)).map(({ id }) => id).sort(), ['a', 'b', 'undated']);
});
