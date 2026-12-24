/**
 * Platform CLI · create-operator.mjs
 * `platform operator:create <email>` — the way into a platform nobody can sign
 * in to yet.
 *
 * Every screen that manages operators needs one to open it, and the
 * development seed was the only thing that ever made one. This writes the
 * account, the role and the audit entry in one transaction.
 *
 * NO PASSWORD IS AN ARGUMENT. A command line is kept in the shell's history and
 * shown to everybody on the machine by `ps`. The person sets their own through
 * a one-time link, or it is typed into a prompt that shows nothing.
 * Layer: tooling.
 */

import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';

import { manifestsOf } from './manifests.mjs';

const require = createRequire(import.meta.url);

/**
 * Where the operator role lives.
 *
 * A role belongs to an organization, and a new install has none. Fixed ids, so
 * two first runs at once collide on a primary key instead of making two.
 */
const ORGANIZATION = 'platform-operators';
const ROLE = 'platform-operator-role';

/**
 * Creates an operator, or makes an existing person one.
 *
 * `password` is a function, called only when a new password is really needed,
 * so nobody is asked for one that would then be thrown away. `name` is one too:
 * it is what readers see on this person's posts, and an existing one is kept.
 */
export async function createOperator(root, { email: rawEmail, name, add = false, password, webUrl, url } = {}) {
  const dist = join(root, 'apps/api/dist');
  if (!existsSync(dist)) throw new Error('Build first — `pnpm -r run build`.');
  const databaseUrl = url ?? process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('Set DATABASE_URL (or pass --url=).');
  if (databaseUrl.startsWith('postgres')) throw new Error('This command needs MySQL or MariaDB.');

  const domain = require(join(dist, 'auth/domain/index.js'));
  const { SqlIdentityRepository, SqlVerificationTokenRepository } = require(
    join(dist, 'auth/infrastructure/index.js'),
  );
  const { createMysqlPool, MysqlExecutor } = require(join(dist, 'core/database/mysql-executor.js'));
  const { mysqlDialect } = require(join(dist, 'core/list-engine/dialect.js'));
  const { Query, as, col, compare } = require(join(dist, 'core/query/index.js'));
  const { atTheTerminal } = require(join(dist, 'core/lasting-access/index.js'));
  const { isPlatformPermission } = require(join(root, 'packages/contracts/dist/roles.js'));

  const email = domain.normalizeEmail(String(rawEmail ?? ''));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('Name the person by email address: platform operator:create name@example.com');
  }
  const readName = async () => {
    const [, first, last] = /^(\S+)\s*(.*)$/.exec(((await name?.()) ?? '').trim()) ?? [null, '', ''];
    return {
      firstName: domain.cleanPersonName('firstName', first),
      lastName: domain.cleanPersonName('lastName', last),
    };
  };

  const pool = await createMysqlPool(databaseUrl);
  let tx = null;
  try {
    const [ready] = await pool.query("SHOW TABLES LIKE 'operator_actions'");
    if (ready.length === 0) throw new Error('This database has no tables yet. Run `platform migrate` first.');

    // Asked before the transaction opens: a person may take a minute to type.
    const before = await new SqlIdentityRepository(new MysqlExecutor({ pool }), mysqlDialect).findUserByEmail(email);
    const named = before?.firstName || before?.lastName ? null : await readName();
    const passwordHash =
      password && !before?.passwordHash ? await chosenHash(domain, await password(), email) : null;

    tx = await new MysqlExecutor({ pool }).begin();
    const identity = new SqlIdentityRepository(tx, mysqlDialect);
    const query = new Query(tx, mysqlDialect, { storeScopedTables: [] });
    const table = (name, alias) => query.table(name, { scope: 'none', ...(alias ? { alias } : {}) });

    const operators = (
      await table('role_assignments', 'ra')
        .select(
          as(col('u.id'), 'id'),
          as(col('u.email'), 'email'),
          as(col('r.permissions'), 'permissions'),
        )
        .join('roles', compare(col('r.id'), '=', col('ra.role_id')), 'r')
        .join('users', compare(col('u.id'), '=', col('ra.user_id')), 'u')
        .where('r.category', 'platform')
        .where('u.status', 'active')
        .whereNull('r.deleted_at')
        .whereNull('u.deleted_at')
        .get()
    ).filter(({ permissions }) => (typeof permissions === 'string' ? JSON.parse(permissions) : permissions)?.length > 0);

    const existing = await identity.findUserByEmail(email);
    const already = existing !== null && operators.some((operator) => operator.id === existing.id);

    if (already && existing.passwordHash) {
      throw new Error(`${email} is already an operator. A lost password is reset from the sign-in page.`);
    }
    if (!already && operators.length > 0 && !add) {
      const names = [...new Set(operators.map((operator) => operator.email))];
      throw new Error(
        `This platform already has an operator (${names.join(', ')}). Pass --add to create another one.`,
      );
    }
    if (existing && existing.status !== 'active') {
      throw new Error(`The account ${email} is ${existing.status}. Reactivate it first.`);
    }
    // Signup is open, so anybody can hold an unconfirmed account in this name.
    if (existing && !already && !existing.emailVerifiedAt) {
      throw new Error(`${email} has an account whose address was never confirmed. Reset its password from the sign-in page, which confirms it for whoever reads that mailbox, then run this again.`);
    }

    const now = new Date();
    const userId = existing?.id ?? randomUUID();
    if (!existing) {
      await identity.createUser(
        {
          id: userId, email, emailVerifiedAt: now, secondaryEmail: null,
          firstName: named?.firstName ?? '', lastName: named?.lastName ?? '',
          status: 'active', mfaEnabled: false, providerRef: null, locale: 'en-US', timeZone: 'UTC', createdAt: now,
        },
        passwordHash,
      );
    } else if (passwordHash) {
      if (!(await identity.setFirstPassword(atTheTerminal(query), userId, passwordHash))) {
        throw new Error(`${email} was given a password a moment ago. Run this again.`);
      }
    }

    if (existing && named?.firstName) {
      await table('users').where('id', userId).update({ first_name: named.firstName, last_name: named.lastName });
    }

    if (!already) {
      if (!(await table('organizations').where('id', ORGANIZATION).first())) {
        await identity.createOrganization({ id: ORGANIZATION, name: 'Platform operators', requireSecureSignIn: false });
      }
      if (!(await table('roles').where('id', ROLE).first())) {
        const declared = manifestsOf(root).flatMap((manifest) => (manifest.permissions ?? []).map(({ key }) => key));
        await identity.createRole({
          id: ROLE, organizationId: ORGANIZATION, storeId: null, category: 'platform',
          name: 'Platform operator', description: 'Governs every store; belongs to no tenant.',
          permissions: [...new Set(declared.filter(isPlatformPermission))].sort(),
          system: true, grantsApproval: false,
        });
      }
      await identity.assignRole(atTheTerminal(query), {
        id: randomUUID(), organizationId: ORGANIZATION, userId, roleId: ROLE, storeId: null,
      });
    }

    // A person with a password signs in with it; anybody else needs a link.
    let link = null;
    if (!existing?.passwordHash && !passwordHash) {
      const tokens = new SqlVerificationTokenRepository(query);
      await tokens.revokeOutstanding(userId, 'password-reset');
      const secret = domain.generateToken(32);
      await tokens.create({
        id: randomUUID(), userId, purpose: 'password-reset', tokenHash: domain.hashToken(secret),
        status: 'pending', expiresAt: domain.expiryFor('password-reset', now), usedAt: null, createdAt: now,
      });
      link = domain.verificationUrl({ baseUrl: webUrl, purpose: 'password-reset', token: secret });
    }

    // The terminal is the actor: no signed-in person did this.
    await table('operator_actions').insert([
      {
        id: randomUUID(),
        actor_id: 'terminal',
        action: already ? 'user.operator_access_renewed' : 'user.operator_granted',
        subject_type: 'user',
        subject_id: userId,
        reason: `From the terminal, by the system account "${userInfo().username}".`,
        from_status: null,
        to_status: 'active',
        created_at: now,
        version: 1,
      },
    ]);

    await tx.commit();
    return {
      email, named: named === null || Boolean(named.firstName), created: !existing, renewed: already, link, expiresInMinutes: domain.TOKEN_TTL_SECONDS['password-reset'] / 60,
    };
  } catch (error) {
    await tx?.rollback();
    if (error?.code === 'ER_DUP_ENTRY') {
      throw new Error('Another run of this command finished first. Nothing was changed by this one.');
    }
    throw error;
  } finally {
    await pool.end();
  }
}

async function chosenHash(domain, password, email) {
  const policy = domain.checkPasswordPolicy(password, { email });
  if (!policy.ok) throw new Error(`That password ${policy.problems.join('; ')}.`);
  return domain.hashPassword(password);
}

/** Asks for the name in a terminal. Anywhere else nobody can answer, so nothing is asked. */
export async function promptName() {
  if (!process.stdin.isTTY) return '';
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await new Promise((resolve) => {
      reader.once('close', () => resolve(''));
      reader.question('Their name, as readers will see it on posts (Enter to leave it out): ', resolve);
    });
  } finally {
    reader.close();
  }
}

/** Asks twice on the terminal, echoing nothing. */
export async function promptPassword() {
  if (!process.stdin.isTTY) throw new Error('--prompt needs a terminal to type into. Leave it out to get a link.');
  const silent = new Writable({ write: (chunk, encoding, done) => done() });
  const reader = createInterface({ input: process.stdin, output: silent, terminal: true });
  const ask = (label) =>
    new Promise((resolve, reject) => {
      process.stdout.write(label);
      reader.once('SIGINT', () => reject(new Error('Cancelled. Nothing was changed.')));
      reader.question('', (answer) => {
        process.stdout.write('\n');
        resolve(answer);
      });
    });
  try {
    const first = await ask('New password: ');
    if ((await ask('The same again: ')) !== first) throw new Error('The two passwords differ. Nothing was changed.');
    return first;
  } finally {
    reader.close();
  }
}
