/**
 * Platform CLI · grant-owners.mjs
 * Makes the people who signed up before the owner role was given to them the
 * owners of the organisations they created.
 *
 *   platform owners:grant [--write] [--url=]
 *   platform owners:grant --organization=<id> --owner=<email> [--although-partner] [--write] [--url=]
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
 *   - no partner's access to any of its stores is open or asked for. One that
 *     was removed or refused says nothing about who the owner is;
 *   - that person does not work for a partner ever linked to one of its stores:
 *     they may have opened it for a client;
 *   - the account is active.
 *
 * With `--organization` and `--owner` the operator decides instead, for that
 * organisation only, for somebody who can enter one of its stores, and only
 * while it has no owner. Somebody who works for a linked partner is refused
 * unless `--although-partner` is added: it is the one way a partner could
 * become the owner of a client's store. Every role given is in the audit log.
 * Layer: tooling.
 */

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { userInfo } from 'node:os';
import { join } from 'node:path';

import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/** What `StoreProvisioningService` writes on the role it makes with a store. */
const MADE_WITH_STORE = 'Created with the store, for whoever created it.';
const RUNS_STORE = ['store.staff.manage', 'store.settings.manage'];

const listOf = (value) => (typeof value === 'string' ? JSON.parse(value) : (value ?? []));

/** The people who hold the owner role in the whole organisation. */
const ownersOf = (grants, ownerRole) => grants
  .filter((grant) => grant.store_id === null && Number(grant.system) === 1 && grant.name === ownerRole)
  .map((grant) => grant.user_id);

/** Words in quotation marks are the screens' own; `upgrade-guide.test.mjs` holds them to that. */
export const CONFIRM_FIRST =
  'the address of that account was never confirmed. The owner signs in themselves, opens the store and presses ' +
  '“Resend confirmation” under “Confirm your email”; nobody is interrupted. Only if they forgot the password do they ask for a reset, ' +
  'themselves, and answer “This is mine, keep it”: the other answer gives them an empty account without the store';

/** The link of a partner this person works for, or worked for, if there is one. */
const linkOf = (links, userId) => links.find((link) => link.people.has(userId));

/** The person who certainly created this organisation, or why nobody is. */
export function certainOwner({ stores, seats, grants, links, users }) {
  if (stores.every((store) => store.deleted_at)) return { skip: 'it has no store' };
  if (grants.some((grant) => grant.store_id === null)) return { skip: 'somebody already holds a role in the whole organisation' };
  const open = links.find((link) => link.status !== 'revoked' && !link.deleted_at);
  if (open) return { skip: `the partner ${open.partner} is linked to its store ${open.store} (${open.status})` };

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
  const own = linkOf(links, userId);
  if (own) return { skip: `whoever opened it works for the partner ${own.partner}, which was linked to its store ${own.store}` };
  return { userId };
}

/** The stores of the organisation this person can enter. */
const entered = ({ stores, seats }, userId) =>
  stores.filter((store) => !store.deleted_at &&
    seats.some((seat) => seat.user_id === userId && seat.store_id === store.id && seat.status === 'active'));

/** Why the person the operator named cannot be the owner, or what is known of them. */
export function namedOwner(facts, user, { ownerRole, althoughPartner = false }) {
  if (ownersOf(facts.grants, ownerRole).length > 0) return { refuse: 'it already has an owner' };
  if (user?.status !== 'active') return { refuse: 'no active account has that email address' };
  // Sign-up is open, so anybody can hold an unconfirmed account in this name.
  if (!user.email_verified_at) return { refuse: CONFIRM_FIRST };
  const stores = entered(facts, user.id);
  if (stores.length === 0) return { refuse: 'that person can enter none of its stores' };

  const own = linkOf(facts.links, user.id);
  const partner = own && `works for the partner ${own.partner}, linked to its store ${own.store} (${own.status})`;
  if (own && !althoughPartner) {
    return {
      refuse: `that person ${partner}. The store may be a client’s, and its owner can remove everybody else. ` +
        'If it is really theirs, add --although-partner',
    };
  }
  const opened = facts.seats.some((seat) =>
    seat.user_id === user.id && !seat.invited_by && !seat.invitation_id && stores.some((store) => store.id === seat.store_id));
  return {
    userId: user.id,
    notes: [...(own ? [partner] : []), ...(opened ? [] : ['was invited to its stores and opened none of them'])],
  };
}

export async function grantOwners(root, { url, write = false, organization: only, owner: named, althoughPartner = false, tell = () => {} } = {}) {
  if (Boolean(only) !== Boolean(named)) throw new Error('--organization= and --owner= go together.');
  if (althoughPartner && !named) throw new Error('--although-partner goes with --organization= and --owner=.');
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first — `pnpm -r run build`.');
  const databaseUrl = url ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL (or pass --url=).');
  if (databaseUrl.startsWith('postgres')) throw new Error('This command needs MySQL or MariaDB.');

  const { SYSTEM_ROLES, CORE_PERMISSIONS, normalizeEmail } = require(join(dist, 'auth/domain/index.js'));
  const { SqlIdentityRepository } = require(join(dist, 'auth/infrastructure/index.js'));
  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { Query, as, col, compare } = require(join(dist, 'core/query/index.js'));
  const { atTheTerminal } = require(join(dist, 'core/lasting-access/index.js'));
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
  const owned = [];
  const skipped = [];

  /**
   * Holds the account until the end: the company's row first, then this one, the
   * order everything that gives access takes them in. False if it is no longer
   * active, or the address now belongs to another account.
   */
  const hold = async (within, user) =>
    Number(await within.table('users', { scope: 'none' })
      .where('id', user.id).where('email', user.email).where('status', 'active').whereNull('deleted_at')
      .update({ updated_at: new Date() })) > 0;

  /** Everything the decision rests on, for one organisation. */
  const read = async (query, organizationId) => {
    const from = (name, alias) => query.table(name, { scope: 'none', ...(alias ? { alias } : {}) });
    const ours = (name) => from(name).where('organization_id', organizationId);
    // One after another: a transaction has one connection. Deleted stores too,
    // or the oldest one left would pass for the first.
    const stores = await ours('stores').select('id', 'name', 'created_at', 'deleted_at').get();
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
    // Removed ones too: whose they were still says who might have opened it.
    const linked = storeIds.length
      ? await from('partner_store_links', 'l')
        .select(
          as(col('l.store_id'), 'store_id'), as(col('l.status'), 'status'), as(col('l.deleted_at'), 'deleted_at'),
          as(col('p.id'), 'partner_id'), as(col('p.name'), 'partner'), as(col('p.owner_user_id'), 'owner'),
        )
        .join('partners', compare(col('p.id'), '=', col('l.partner_id')), 'p')
        .whereIn('l.store_id', storeIds)
        .get()
      : [];
    const staff = linked.length
      ? await from('partner_staff').select('partner_id', 'user_id')
        .whereIn('partner_id', [...new Set(linked.map((link) => link.partner_id))]).get()
      : [];
    const userIds = [...new Set(grants.map((grant) => grant.user_id))];
    const users = userIds.length
      ? await from('users').select('id', 'email', 'status').whereIn('id', userIds).whereNull('deleted_at').get()
      : [];
    return {
      stores, seats, grants,
      links: linked.map((link) => ({
        ...link,
        store: stores.find((store) => store.id === link.store_id).name,
        people: new Set([link.owner, ...staff.filter((one) => one.partner_id === link.partner_id).map((one) => one.user_id)]),
      })),
      users: new Map(users.map((user) => [user.id, user])),
    };
  };

  try {
    const query = new Query(new MysqlExecutor({ pool }), mysqlDialect, { storeScopedTables: [] });
    const every = query.table('organizations', { scope: 'none' })
      .select('id', 'name').whereNull('deleted_at').orderBy('created_at');
    const organizations = await (only ? every.where('id', only) : every).get();
    if (only && organizations.length === 0) throw new Error(`no organization has the id "${only}".`);

    const person = named
      ? await query.table('users', { scope: 'none' }).select('id', 'email', 'status', 'email_verified_at')
        .where('email', normalizeEmail(named)).whereNull('deleted_at').first()
      : null;

    for (const organization of organizations) {
      const tx = write ? await new MysqlExecutor({ pool }).begin() : null;
      try {
        const within = tx ? new Query(tx, mysqlDialect, { storeScopedTables: [] }) : query;
        // The lock staff changes take, so nobody becomes an owner in between.
        if (tx) {
          await within.table('organizations', { scope: 'none' })
            .where('id', organization.id).update({ updated_at: new Date() });
        }
        if (tx && person?.status === 'active' && !(await hold(within, person))) {
          throw new Error(`the account ${person.email} changed just now. Run the command again.`);
        }
        const facts = await read(within, organization.id);
        const owners = ownersOf(facts.grants, owner.name);
        if (!named && owners.length > 0) {
          owned.push({ ...organization, emails: owners.map((id) => facts.users.get(id)?.email).filter(Boolean) });
          await tx?.rollback();
          continue;
        }
        const { userId, skip, refuse, notes = [] } = named
          ? namedOwner(facts, person, { ownerRole: owner.name, althoughPartner })
          : certainOwner(facts);
        if (refuse) throw new Error(`${organization.name}: ${refuse}. Nothing was changed.`);
        if (skip) {
          skipped.push({ ...organization, reason: skip });
          await tx?.rollback();
          continue;
        }
        const { email } = person ?? facts.users.get(userId);
        if (tx && !person && !(await hold(within, facts.users.get(userId)))) {
          skipped.push({ ...organization, reason: 'its administrator’s account changed just now' });
          await tx.rollback();
          continue;
        }
        if (named) {
          const names = (stores) => stores.map((store) => store.name).join(', ');
          tell(`  organization  ${organization.name} (${organization.id})`);
          tell(`  its stores    ${names(facts.stores.filter((store) => !store.deleted_at))}`);
          tell(`  person        ${email}, who can enter ${names(entered(facts, userId))}`);
          for (const note of notes) tell(`  note          ${email} ${note}.`);
          tell('');
        }
        if (tx) {
          const identity = new SqlIdentityRepository(tx, mysqlDialect);
          const roleId = randomUUID();
          await identity.createRole({
            id: roleId, organizationId: organization.id, storeId: null, category: owner.category,
            name: owner.name, description: 'Created with the organization, for whoever created it.',
            permissions, system: true, grantsApproval: owner.grantsApproval,
          });
          await identity.assignRole(atTheTerminal(within), {
            id: randomUUID(), organizationId: organization.id, userId, roleId, storeId: null,
          });
          // The terminal is the actor: no signed-in person did this.
          await within.table('operator_actions', { scope: 'none' }).insert([{
            id: randomUUID(), actor_id: 'terminal', action: 'user.owner_granted', subject_type: 'user', subject_id: userId,
            reason: `Owner of ${organization.name} (${organization.id}), ${named ? 'named' : 'found by owners:grant'} from the terminal, ` +
              `by the system account "${userInfo().username}".${notes.map((note) => ` This person ${note}.`).join('')}`,
            from_status: null, to_status: 'active', created_at: new Date(), version: 1,
          }]);
          await tx.commit();
        }
        granted.push({ ...organization, email });
      } catch (error) {
        await tx?.rollback();
        throw error;
      }
    }
  } finally {
    await pool.end();
  }
  return { granted, owned, skipped, written: write };
}

/** What the command prints. The person who runs it decides from this list. */
export function printOwners({ granted, owned, skipped, written }) {
  for (const entry of granted) console.log(`  ${written ? 'owner now' : 'would own'}  ${entry.name} (${entry.id})  ${entry.email}`);
  for (const entry of owned) console.log(`  has an owner  ${entry.name} (${entry.id})  ${entry.emails.join(', ')}`);
  for (const entry of skipped) console.log(`  left alone  ${entry.name} (${entry.id})  ${entry.reason}`);
  console.log(`\n${granted.length} ${written ? 'made owner' : 'would be made owner'}, ${owned.length} with an owner already, ${skipped.length} left alone.`);
  if (skipped.length > 0) {
    console.log('To name the owner of one that was left alone: owners:grant --organization=<id> --owner=<email>');
  }
  if (!written && granted.length > 0) console.log('Nothing was changed. Read the list, then run it again with --write to apply.');
}
