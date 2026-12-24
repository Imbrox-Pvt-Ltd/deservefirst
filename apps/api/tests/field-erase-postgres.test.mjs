/**
 * apps/api · tests/field-erase-postgres.test.mjs
 * Counting and erasing what a removed field still holds, on Postgres.
 *
 * MySQL is held to the same by field-rules.e2e. The tables here come from the
 * manifest, in a schema of their own that is dropped afterwards. Runs when
 * DF_TEST_PG_DATABASE names a database this may write to.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { after, before, test } from 'node:test';

import { buildEntityDdl } from '../dist/core/database/schema-builder.js';
import { postgresDialect } from '../dist/core/list-engine/dialect.js';
import { jobContext, withRequestContext } from '../dist/core/tenant-context/index.js';
import { contentManifest } from '../dist/modules/content/content.manifest.js';
import { SqlEntryRepository, SqlHeldFieldValues } from '../dist/modules/content/infrastructure/index.js';
import { skipNote } from './stack.mjs';

const database = String(process.env.DF_TEST_PG_DATABASE ?? '').trim();
const skip = !database && skipNote('Postgres database', 'DF_TEST_PG_DATABASE');
const SCHEMA = 'field_erase_check';
const TABLES = ['metaobject_entries', 'metaobject_entry_revisions', 'pages', 'page_revisions'];

const psql = (sql) =>
  execFileSync('psql', ['-d', database, '-v', 'ON_ERROR_STOP=1', '-qtA'], {
    input: `SET client_min_messages = warning; SET TIME ZONE 'UTC'; SET search_path = ${SCHEMA};\n${sql}`,
    encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'],
  }).trim();
const literal = (value) =>
  value === null ? 'NULL' : typeof value === 'number' || typeof value === 'boolean'
    ? String(value)
    : `'${String(value instanceof Date ? value.toISOString() : value).replaceAll("'", "''")}'`;
const filled = (sql, parameters) => sql.replace(/\$(\d+)/g, (_, n) => literal(parameters[n - 1]));
const executor = {
  query: async (sql, parameters) => JSON.parse(psql(`SELECT COALESCE(json_agg(q), '[]') FROM (${filled(sql, parameters)}) q;`)),
  execute: async (sql, parameters) => ({
    affectedRows: Number(psql(`WITH done AS (${filled(sql, parameters)} RETURNING 1) SELECT COUNT(*) FROM done;`)),
  }),
};
const insert = (table, row) =>
  psql(`INSERT INTO ${table} (${Object.keys(row).map((name) => `"${name}"`).join(', ')}) VALUES (${Object.values(row).map(literal).join(', ')});`);
/** One JSON column of every row, by id. */
const held = (table, column) =>
  JSON.parse(psql(`SELECT json_object_agg(id, CAST("${column}" AS JSONB)) FROM ${table};`));

const both = JSON.stringify({ photo: 'x', name: 'n' });
/** A key a path would have to quote. */
const odd = '0e17c600-9e9f-43f2-9d24-0a862317c4b0';

before(() => {
  if (skip) return;
  psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE; CREATE SCHEMA ${SCHEMA};`);
  const ddls = contentManifest.entities
    .filter(({ tableName }) => TABLES.includes(tableName))
    .map((entity) => buildEntityDdl(postgresDialect, entity, contentManifest.resources.find((resource) => resource.entity === entity.name)));
  psql(ddls.flatMap((ddl) => [ddl.createTable, ...ddl.indexes.map((index) => index.sql)]).map((sql) => `${sql};`).join('\n'));
  psql('CREATE TABLE IF NOT EXISTS pages_metafields (id TEXT, store_id TEXT, owner_id TEXT, definition_id TEXT, value TEXT);');
  // Only what the statements read: the rest of each table is somebody else's test.
  for (const table of TABLES) {
    psql(`DO $$ DECLARE c record; BEGIN FOR c IN SELECT column_name FROM information_schema.columns WHERE table_schema='${SCHEMA}' AND table_name='${table}' AND is_nullable='NO' AND column_name NOT IN ('id') LOOP EXECUTE format('ALTER TABLE ${table} ALTER COLUMN %I DROP NOT NULL', c.column_name); END LOOP; END $$;`);
  }
  const entry = (id, store, definition, more = {}) =>
    insert('metaobject_entries', { id, store_id: store, definition_id: definition, handle: id, values: both, display_name: id, status: 'draft', ...more });
  entry('a', 's1', 'd1');
  entry('deleted', 's1', 'd1', { deleted_at: '2026-01-01' });
  entry('other-type', 's1', 'd2');
  entry('other-store', 's2', 'd1');
  entry('without', 's1', 'd1', { values: '{"name":"n"}' });
  insert('metaobject_entry_revisions', { id: 'ra', store_id: 's1', entry_id: 'a', values: both });
  insert('metaobject_entry_revisions', { id: 'rb', store_id: 's1', entry_id: 'other-type', values: both });
  insert('metaobject_entry_revisions', { id: 'rc', store_id: 's2', entry_id: 'other-store', values: both });

  const fields = JSON.stringify({ [odd]: 'x', kept: 'y' });
  for (const [store, page] of [['s1', 'p1'], ['s2', 'p2']]) {
    insert('pages', { id: page, store_id: store, handle: page, title: page });
    insert('pages_metafields', { id: `v${page}`, store_id: store, owner_id: page, definition_id: odd, value: 'x' });
    insert('page_revisions', { id: `r${page}`, store_id: store, custom_fields: fields });
  }
});

after(() => {
  if (!skip) psql(`DROP SCHEMA IF EXISTS ${SCHEMA} CASCADE;`);
});

test('an entry’s hidden value is counted and erased, versions included, in one type of one store', { skip }, async () => {
  const entries = new SqlEntryRepository(executor, postgresDialect);
  await withRequestContext(jobContext('s1'), async () => {
    assert.equal(await entries.countHolding('d1', 'photo'), 1);
    await entries.eraseValues('d1', 'photo');
    assert.equal(await entries.countHolding('d1', 'photo'), 0);
  });
  const without = { name: 'n' };
  const all = { name: 'n', photo: 'x' };
  assert.deepEqual(held('metaobject_entries', 'values'), { a: without, deleted: without, 'other-type': all, 'other-store': all, without });
  assert.deepEqual(held('metaobject_entry_revisions', 'values'), { ra: without, rb: all, rc: all });
});

test('a page’s hidden value goes the same way', { skip }, async () => {
  const values = new SqlHeldFieldValues(executor, postgresDialect, 'pages_metafields', 'page_revisions');
  await withRequestContext(jobContext('s1'), async () => {
    assert.deepEqual([...(await values.held())], [[odd, { records: 1, published: 0, reach: 'draft' }]]);
    await values.erase(odd);
    assert.deepEqual([...(await values.held())], []);
  });
  assert.equal(psql('SELECT string_agg(id, \',\') FROM pages_metafields;'), 'vp2');
  assert.deepEqual(held('page_revisions', 'custom_fields'), { rp1: { kept: 'y' }, rp2: { [odd]: 'x', kept: 'y' } });
});
