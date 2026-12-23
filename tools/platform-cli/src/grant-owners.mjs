#!/usr/bin/env node
/**
 * Platform CLI · grant-owners.mjs
 * Makes the people who signed up before the owner role was given to them the
 * owners of the organisations they created.
 *
 *   node tools/platform-cli/src/grant-owners.mjs [--write] [--url=]
 *
 * It reports, and changes nothing without `--write`. A command and not a
 * migration, because it widens what a person can do and somebody should read
 * the list first.
 *
 * Only where ownership is CERTAIN. All of these, or the organisation is left
 * alone and named with the reason:
 *   - nobody holds a role in the whole organisation;
 *   - exactly one person administers any of its stores, by any role;
 *   - that person's seat in its FIRST store was not an invitation, and their
 *     role there is the one store creation wrote;
 *   - no partner is linked to any of its stores;
 *   - the account is active.
 * Layer: tooling.
 */

import { randomUUID } from 'node:crypto';
import { existsSync, realpathSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/** What `StoreProvisioningService` writes on the role it makes with a store. */
const MADE_WITH_STORE = 'Created with the store, for whoever created it.';
const RUNS_STORE = ['store.staff.manage', 'store.settings.manage'];

const listOf = (value) => (typeof value === 'string' ? JSON.parse(value) : (value ?? []));

/** The person who certainly created this organisation, or why nobody is. */
export function certainOwner({ stores, seats, grants, partnerStores, users }) {
  if (stores.every((store) => store.deleted_at)) return { skip: 'it has no store' };
  if (grants.some((grant) => grant.store_id === null)) return { skip: 'somebody already holds a role in the whole organisation' };
  if (stores.some((store) => partnerStores.has(store.id))) return { skip: 'a partner is linked to one of its stores' };

  const runs = grants.filter(
    (grant) => grant.name === 'Store administrator' || listOf(grant.permissions).some((key) => RUNS_STORE.includes(key)),
  );
  const people = [...new Set(runs.map((grant) => grant.user_id))];
  if (people.length !== 1) {
    return { skip: people.length === 0 ? 'nobody administers it' : `${people.length} people administer it` };
  }

  const [userId] = people;
  const first = stores.reduce((a, b) => (Number(new Date(b.created_at)) < Number(new Date(a.created_at)) ? b : a));
  const seat = seats.find((entry) => entry.user_id === userId && entry.store_id === first.id);
  const made = runs.some(
    (grant) => grant.store_id === first.id && Number(grant.system) === 1 && grant.description === MADE_WITH_STORE,
  );
  if (!seat || seat.status !== 'active' || seat.invited_by || seat.invitation_id || !made) {
    return { skip: 'its administrator did not create its first store' };
  }
  if (users.get(userId)?.status !== 'active') return { skip: 'its administrator’s account is not active' };
  return { userId };
}

export async function grantOwners(root, { url, write = false } = {}) {
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first — `pnpm -r run build`.');
  const databaseUrl = url ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL (or pass --url=).');
  if (databaseUrl.startsWith('postgres')) throw new Error('This command needs MySQL or MariaDB.');

  const { SYSTEM_ROLES, CORE_PERMISSIONS } = require(join(dist, 'auth/domain/index.js'));
  const { SqlIdentityRepository } = require(join(dist, 'auth/infrastructure/index.js'));
  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { Query, as, col, compare } = require(join(dist, 'core/query/index.js'));
  const { isStoreGrantable } = require(join(root, 'packages/contracts/dist/index.js'));

  const owner = SYSTEM_ROLES.find((role) => role.key === 'owner');
  const permissions = [
    ...new Set(
      [...CORE_PERMISSIONS, ...manifestsOf(root).flatMap((manifest) => manifest.permissions ?? [])]
        .filter((entry) => entry.categories.includes('organization') || isStoreGrantable(entry))
        .map((entry) => entry.key),
    ),
  ];

  const pool = await createMysqlPool(databaseUrl);
  const granted = [];
  const skipped = [];

  /** Everything the decision rests on, for one organisation. */
  const read = async (query, organizationId) => {
    const from = (name, alias) => query.table(name, { scope: 'none', ...(alias ? { alias } : {}) });
    const ours = (name) => from(name).where('organization_id', organizationId);
    // One after another: a transaction has one connection. Deleted stores too,
    // or the oldest one left would pass for the first.
    const stores = await ours('stores').select('id', 'created_at', 'deleted_at').get();
    const seats = await ours('memberships')
      .select('user_id', 'store_id', 'status', 'invited_by', 'invitation_id')
      .whereNull('deleted_at')
      .get();
    const grants = await from('role_assignments', 'ra')
      .select(
        as(col('ra.user_id'), 'user_id'), as(col('ra.store_id'), 'store_id'), as(col('r.name'), 'name'),
        as(col('r.system'), 'system'), as(col('r.description'), 'description'), as(col('r.permissions'), 'permissions'),
      )
      .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
      .where('ra.organization_id', organizationId)
      .whereNull('r.deleted_at')
      .get();
    const storeIds = stores.map((store) => store.id);
    const links = storeIds.length ? await from('partner_store_links').select('store_id').whereIn('store_id', storeIds).get() : [];
    const userIds = [...new Set(grants.map((grant) => grant.user_id))];
    const users = userIds.length
      ? await from('users').select('id', 'email', 'status').whereIn('id', userIds).whereNull('deleted_at').get()
      : [];
    return {
      stores, seats, grants,
      partnerStores: new Set(links.map((link) => link.store_id)),
      users: new Map(users.map((user) => [user.id, user])),
    };
  };

  try {
    const query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
    const organizations = await query.table('organizations', { scope: 'none' })
      .select('id', 'name').whereNull('deleted_at').orderBy('created_at').get();

    for (const organization of organizations) {
      const tx = write ? await new MysqlExecutor({ pool }).begin() : null;
      try {
        const within = tx ? new Query(tx, mysqlDialect, { storeScopedTables: [] }) : query;
        // The lock staff changes take, so nobody becomes an owner in between.
        if (tx) {
          await within.table('organizations', { scope: 'none' })
            .where('id', organization.id).update({ updated_at: new Date() });
        }
        const facts = await read(within, organization.id);
        const { userId, skip } = certainOwner(facts);
        if (skip) {
          skipped.push({ ...organization, reason: skip });
          await tx?.rollback();
          continue;
        }
        if (tx) {
          const identity = new SqlIdentityRepository(tx, mysqlDialect);
          const roleId = randomUUID();
          await identity.createRole({
            id: roleId, organizationId: organization.id, storeId: null, category: owner.category,
            name: owner.name, description: 'Created with the organization, for whoever created it.',
            permissions, system: true, grantsApproval: owner.grantsApproval,
          });
          await identity.assignRole({
            id: randomUUID(), organizationId: organization.id, userId, roleId, storeId: null,
          });
          await tx.commit();
        }
        granted.push({ ...organization, email: facts.users.get(userId).email });
      } catch (error) {
        await tx?.rollback();
        throw error;
      }
    }
  } finally {
    await pool.end();
  }
  return { granted, skipped, written: write };
}

const HERE = fileURLToPath(import.meta.url);
if (process.argv[1] && realpathSync(process.argv[1]) === HERE) {
  const args = process.argv.slice(2);
  try {
    if (args.some((arg) => arg !== '--write' && !arg.startsWith('--url='))) {
      throw new Error('Usage: grant-owners.mjs [--write] [--url=]');
    }
    const result = await grantOwners(resolve(dirname(HERE), '../../..'), {
      write: args.includes('--write'),
      url: args.find((arg) => arg.startsWith('--url='))?.slice('--url='.length),
    });
    for (const entry of result.granted) console.log(`  ${result.written ? 'owner now' : 'would own'}  ${entry.name} (${entry.id})  ${entry.email}`);
    for (const entry of result.skipped) console.log(`  left alone  ${entry.name} (${entry.id})  ${entry.reason}`);
    console.log(`\n${result.granted.length} ${result.written ? 'made owner' : 'would be made owner'}, ${result.skipped.length} left alone.`);
    if (!result.written && result.granted.length > 0) console.log('Nothing was changed. Run it again with --write to apply.');
  } catch (error) {
    console.error(`grant-owners failed: ${error.message}`);
    process.exit(1);
  }
}
