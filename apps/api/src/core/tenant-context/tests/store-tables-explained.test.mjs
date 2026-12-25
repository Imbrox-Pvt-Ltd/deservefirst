/**
 * Core · tenant-context/tests/store-tables-explained.test.mjs
 * Every table with a `store_id` is declared as a store's, or says why not.
 *
 * The query adapter adds the store, and the guard asks for it, only for tables
 * a manifest declares. A new table with that column and neither would be read
 * across every store with nobody the wiser.
 * Layer: tests.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

import { ModuleRegistry } from '../../../../dist/core/module-registry/registry.js';
import { manifestsOf } from '../../../../../../tools/platform-cli/src/manifests.mjs';

const ROOT = new URL('../../../../../../', import.meta.url).pathname;

/** Who reads each of these across stores, and what confines the read instead. */
const EXPLAINED = {
  app_authorization_codes: 'Exchanged by an app that is not signed in to a store: found by the one-time code, which names the store.',
  app_history: 'An app’s author reads what happened to their app on every store. Confined by the app, whose owner is asked first.',
  app_installations: 'An app’s author and the operator count installs across stores. A store’s own is asked for by app and store.',
  app_request_logs: 'An app’s author reads their app’s calls on every store. No store screen reads it.',
  app_tokens: 'Found by the token’s hash before any store is known: the row is what says which store it opens.',
  catalog_adoptions: 'An organisation’s: it lists which of its stores use a catalogue. Confined by organisation.',
  memberships: 'Says which stores a person may enter, so it is read before a store is chosen. Confined by person or organisation.',
  partner_store_links: 'Between a partner and a store. The partner lists its stores; a store lists its partners by its own id.',
  platform_module_stores: 'The operator’s: which stores a module is released to. A store reads only its own handles.',
  role_assignments: 'Read with the memberships, before a store is chosen. Confined by person or organisation.',
  roles: 'An organisation’s, or the platform’s. The store narrows a role and does not own it.',
  stores_metafields: 'The fields of the shop itself, and the shop is not one of a store’s records. Each reader names the store.',
  sessions: 'Found by the session’s own secret: the row is what says which store is open.',
};

/**
 * Histories of records that stand above stores. The column says where somebody
 * was when they made the change, and may be empty.
 */
const HISTORIES = [
  'ad_campaigns', 'app_automation_tokens', 'app_installations', 'app_scope_approvals', 'app_versions', 'apps',
  'business_entities', 'catalogs', 'function_deployments', 'memberships', 'organizations', 'partner_staff',
  'partner_store_links', 'partners', 'platform_module_states', 'platform_settings', 'role_assignments', 'roles', 'stores', 'users',
].map((name) => `${name}_timeline`);
/** The words of an organisation’s catalogue in other languages, found by the catalogue. */
EXPLAINED.catalogs_translations = 'An organisation’s catalogue in other languages: found by the catalogue, which the organisation confines.';

/** Tables whose migrations give them the column. */
function withStoreColumn(files) {
  const found = new Set();
  for (const sql of files) {
    for (const statement of sql.split(';')) {
      const table = /\b(?:CREATE TABLE(?: IF NOT EXISTS)?|ALTER TABLE)\s+[`"]?(\w+)/i.exec(statement)?.[1];
      if (table && /^\s*(?:ADD (?:COLUMN )?)?[`"]?store_id[`"]?\s+(?:VAR)?CHAR/im.test(statement)) found.add(table);
    }
  }
  return found;
}

const migrations = readdirSync(join(ROOT, 'migrations')).filter((name) => name.endsWith('.sql')).sort()
  .map((name) => readFileSync(join(ROOT, 'migrations', name), 'utf8'));

test('a table with a store column is declared as a store’s or explained', () => {
  const registry = new ModuleRegistry();
  const waiting = [...manifestsOf(ROOT)];
  for (const manifest of waiting) registry.register(manifest);
  registry.seal();
  const declared = new Set(registry.storeScopedTables());
  const found = withStoreColumn(migrations);
  assert.ok(found.size > 150, `only ${found.size} tables were recognised in the migrations`);

  const explained = new Set([...Object.keys(EXPLAINED), ...HISTORIES]);
  const neither = [...found].filter((table) => !declared.has(table) && !explained.has(table)).sort();
  assert.deepEqual(neither, [], 'Declare the entity with store scope in its manifest, or say here who may read it across stores.');

  const idle = [...explained].filter((table) => declared.has(table) || !found.has(table)).sort();
  assert.deepEqual(idle, [], 'These need no explanation any more.');
});

test('a new table is noticed, however the migration writes it', () => {
  assert.deepEqual(
    [...withStoreColumn([
      'CREATE TABLE `a_new_one` (\n  `id` VARCHAR(64),\n  `store_id` VARCHAR(64) NOT NULL\n);\nALTER TABLE `older`\n  ADD COLUMN `store_id` VARCHAR(64);',
      'CREATE TABLE none_here (\n  id VARCHAR(64)\n);\nCREATE INDEX i ON none_here (store_id);',
    ])],
    ['a_new_one', 'older'],
  );
});
