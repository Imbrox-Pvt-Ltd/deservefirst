/**
 * Platform CLI · deployment-doctor.mjs
 * `platform doctor` — is this server ready for other people?
 *
 * Reads and never changes anything: no file, no table, no email. It is run by
 * somebody who may paste what it prints into a chat, so no line holds a
 * secret's value, and text that came from elsewhere is cleaned first.
 *
 * A problem is something to fix before opening. A warning is worth reading and
 * may be a choice.
 * Layer: tooling.
 */

import { randomBytes } from 'node:crypto';
import { constants, existsSync } from 'node:fs';
import { access, stat, statfs } from 'node:fs/promises';
import { lookup } from 'node:dns/promises';
import { createRequire } from 'node:module';
import { connect as connectPlain, isIP } from 'node:net';
import { availableParallelism, userInfo } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { connect as connectTls } from 'node:tls';

import { listModuleStates } from './module-state.mjs';
import { readMigrations } from './migrate.mjs';

const require = createRequire(import.meta.url);
const PATIENCE_MS = 5000;
/** For a backup, somebody at the database's prompt and these checks. */
const CONNECTIONS_TO_SPARE = 10;

const given = (env, name) => env[name]?.trim() || '';
const finding = (level) => (subject, detail) => ({ level, subject, detail });
const ok = finding('ok');
const warning = finding('warning');
const problem = finding('problem');
const info = finding('info');

/** The accounts `platform seed` makes. Their password is in the source code. */
const SEEDED = ['dev@acme.test', 'operator@deservefirst.test'];

const PASSWORDS = ['SESSION_SECRET', 'SMTP_PASSWORD', 'STORAGE_SECRET_ACCESS_KEY', 'STORAGE_SESSION_TOKEN'];

/** Takes every secret this process was given out of a sentence it did not write. */
export function cleaner(env) {
  const secrets = PASSWORDS.map((name) => env[name]);
  for (const name of ['DATABASE_URL', 'REDIS_URL']) {
    const url = addressOf(env[name]);
    secrets.push(env[name], url?.password, url && decoded(url.password));
  }
  const hidden = [...new Set(secrets.filter(Boolean))].sort((a, b) => b.length - a.length);
  return (text) => hidden.reduce((clean, secret) => clean.replaceAll(secret, '[hidden]'), String(text));
}

const addressOf = (value) => (value && URL.canParse(value.trim()) ? new URL(value.trim()) : null);
function decoded(text) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** Two names a browser treats as one site, as near as can be told without the public list. */
export function sameSite(a, b) {
  const [left, right] = [a, b].map((host) => host.toLowerCase().split('.').reverse());
  let shared = 0;
  while (shared < Math.min(left.length, right.length) && left[shared] === right[shared]) shared += 1;
  // `co.uk` and its like are shared by strangers.
  const suffix = left[0]?.length === 2 && /^(co|com|net|org|gov|ac|edu)$/.test(left[1] ?? '') ? 2 : 1;
  return shared > suffix;
}

/** Everything the settings alone can say. */
export function checkSettings(root, env) {
  const { platformEnv } = require(join(root, 'packages/config/dist/index.js'));
  const { trustedProxies } = require(join(root, 'packages/config/dist/trusted-proxies.js'));
  const mail = require(join(root, 'apps/api/dist/core/mail/index.js'));
  const found = [];
  const fails = (subject, check) => {
    try {
      check();
      return false;
    } catch (error) {
      found.push(problem(subject, error.message));
      return true;
    }
  };

  if (!fails('NODE_ENV', () => platformEnv(env.NODE_ENV))) {
    const mode = platformEnv(env.NODE_ENV);
    found.push(
      mode === 'production'
        ? ok('NODE_ENV', 'production')
        : problem('NODE_ENV', `"${mode}" turns the safeguards off. Remove the line, or set production.`),
    );
  }

  const secret = given(env, 'SESSION_SECRET');
  found.push(
    !secret || secret === 'development-secret-not-for-production'
      ? problem('SESSION_SECRET', 'Not set. Set it to the output of: openssl rand -hex 32')
      : secret.length < 32 || new Set(secret).size < 8
        ? problem('SESSION_SECRET', 'Too easy to guess. Use the output of: openssl rand -hex 32')
        : ok('SESSION_SECRET', 'Set. Its value is not shown.'),
  );

  const database = addressOf(env.DATABASE_URL);
  if (!database) found.push(problem('DATABASE_URL', 'Not set, or not an address: mysql://user:password@127.0.0.1:3306/name'));
  else if (!/^(mysql|mariadb):$/.test(database.protocol)) {
    found.push(problem('DATABASE_URL', 'This release runs on MySQL or MariaDB: the address starts with mysql://'));
  } else {
    if (!database.password) found.push(problem('DATABASE_URL', 'The database user has no password.'));
    else if (database.password === database.username) found.push(problem('DATABASE_URL', 'The password is the user name.'));
    if (database.username === 'root') {
      found.push(warning('DATABASE_URL', 'Uses root. A user that owns only this database can do less harm.'));
    }
  }

  const host = given(env, 'HOST');
  if (!host || host === 'localhost' || /^127\./.test(host)) found.push(ok('HOST', 'Only this machine can reach the ports.'));
  else found.push(warning('HOST', `${host}: other machines can reach the ports. Let only the proxy through the firewall.`));

  if (!fails('TRUSTED_PROXIES', () => trustedProxies(env))) {
    found.push(
      given(env, 'TRUSTED_PROXIES')
        ? ok('TRUSTED_PROXIES', given(env, 'TRUSTED_PROXIES'))
        : problem(
            'TRUSTED_PROXIES',
            'Not set, so all visitors count as one: one person can use up the sign-in attempts of everybody. ' +
              'With the proxy on this machine: TRUSTED_PROXIES=127.0.0.1',
          ),
    );
  }

  found.push(...checkAddresses(root, env));

  const { storageConfigFromEnv } = require(join(root, 'apps/api/dist/modules/files/config/index.js'));
  fails('Uploads', () => {
    const { maxVideoBytes } = storageConfigFromEnv(env);
    found.push(ok('Uploads', `A video may be ${Math.round(maxVideoBytes / 1024 ** 2)} MB. The proxy has to let as much through.`));
  });

  if (env.DF_CSP_ENFORCE !== 'true' || env.DF_CSP === 'off') {
    found.push(warning('DF_CSP_ENFORCE', 'Not "true": any script in a theme runs for everybody who opens that site. See UPGRADE.md, "Content policy".'));
  } else found.push(ok('DF_CSP_ENFORCE', 'Browsers refuse scripts the theme does not own.'));
  if (env.DF_WEBHOOK_ALLOW_LOOPBACK === 'true') {
    found.push(problem('DF_WEBHOOK_ALLOW_LOOPBACK', 'For development only: a webhook could reach services on this machine.'));
  }
  if (env.NODE_TLS_REJECT_UNAUTHORIZED === '0') {
    found.push(problem('NODE_TLS_REJECT_UNAUTHORIZED', 'Turns certificate checks off for everything. Remove it.'));
  }

  if (given(env, 'MAIL_TRANSPORT').toLowerCase() === 'disabled') {
    found.push(warning('Email', 'Turned off: nobody can reset a password or be invited.'));
  } else if (given(env, 'MAIL_TRANSPORT').toLowerCase() === 'memory') {
    found.push(problem('Email', 'MAIL_TRANSPORT=memory keeps every message and sends none. Remove it and set SMTP_HOST.'));
  } else {
    fails('Email', () => {
      const settings = mail.smtpSettings(mail.mailConfigFromEnv(env, 'production'));
      found.push(ok('Email', `${settings.host}:${settings.port}, SMTP_TLS=${settings.tls}, from ${settings.fromEmail}`));
    });
  }
  return found;
}

/** The names visitors use, and whether they fit together. */
function checkAddresses(root, env) {
  const { publicSite, supportAddress } = require(join(root, 'packages/config/dist/index.js'));
  const found = [];
  const admin = addressOf(env.WEB_PUBLIC_URL);
  if (admin?.protocol !== 'https:') {
    found.push(problem('WEB_PUBLIC_URL', 'Set it to the admin as a browser reaches it: https://admin.example.com'));
  } else {
    found.push(ok('WEB_PUBLIC_URL', admin.origin));
    if (addressOf(env.DF_ADMIN_ORIGIN)?.origin !== admin.origin) {
      found.push(problem('DF_ADMIN_ORIGIN', `Must be ${admin.origin} too, or the theme preview stays empty.`));
    }
  }

  for (const [name, read, example, missing] of [
    ['DF_PUBLIC_SITE_URL', publicSite, 'https://example.com', 'the page at an address with no store links to nothing about you'],
    ['DF_SUPPORT_EMAIL', supportAddress, 'help@example.com', 'that page, and the one a suspended store gets, name nobody to write to'],
  ]) {
    const value = read(env[name]);
    found.push(
      value
        ? ok(name, value)
        : warning(name, `${given(env, name) ? 'Cannot be used' : 'Not set'}, so ${missing}. For example ${example}`),
    );
  }

  const stores = given(env, 'DF_STOREFRONT_HOST');
  if (!stores || stores.endsWith('.example')) {
    found.push(problem('DF_STOREFRONT_HOST', 'Set it to the domain stores live under: example-shops.com'));
  } else if (/[/:]/.test(stores)) {
    found.push(problem('DF_STOREFRONT_HOST', 'Must be a name only, with no https:// and no port.'));
  } else if (admin && sameSite(stores, admin.hostname)) {
    found.push(
      warning('DF_STOREFRONT_HOST', `${stores} shares a domain with the admin. A separate one keeps a theme's scripts away from it.`),
    );
  } else found.push(ok('DF_STOREFRONT_HOST', `Stores answer at https://<store>.${stores}`));
  if (given(env, 'DF_STOREFRONT_SCHEME') === 'http') {
    found.push(problem('DF_STOREFRONT_SCHEME', 'http makes every store link insecure. Remove the line.'));
  }
  if (given(env, 'DF_STOREFRONT_PORT')) {
    found.push(warning('DF_STOREFRONT_PORT', 'Puts a port in every store link. Remove the line unless visitors really type one.'));
  }

  const platformHosts = (env.DF_PLATFORM_HOSTS ?? 'localhost,127.0.0.1').split(',').map((name) => name.trim().toLowerCase());
  const api = addressOf(env.API_URL);
  for (const needed of new Set(['127.0.0.1', ...(api ? [api.hostname] : [])])) {
    if (!platformHosts.includes(needed)) {
      found.push(problem('DF_PLATFORM_HOSTS', `Must include ${needed}, or the API takes the admin's calls for a store's.`));
    }
  }

  const files = addressOf(env.STORAGE_PUBLIC_URL);
  if (files?.protocol !== 'https:') {
    found.push(problem('STORAGE_PUBLIC_URL', 'Set it to where pictures are served: https://static.example-shops.com'));
  } else {
    found.push(ok('STORAGE_PUBLIC_URL', files.origin));
    if (!platformHosts.includes(files.hostname)) {
      found.push(
        warning('DF_PLATFORM_HOSTS', `Does not include ${files.hostname}. Right only if a CDN or bucket serves it; through this API, no picture would load.`),
      );
    }
  }

  const unset = ['DF_DOMAIN_CNAME', 'DF_DOMAIN_IPV4'].filter((name) => !given(env, name));
  if (unset.length > 0) {
    found.push(warning(unset.join(', '), 'Not set, so a store is told that connecting its own domain is not set up here.'));
  } else if (isIP(given(env, 'DF_DOMAIN_IPV4')) !== 4) {
    found.push(problem('DF_DOMAIN_IPV4', 'Is not an IPv4 address, and stores are told to point their domains at it.'));
  }
  return found;
}

/** One connection, and optionally one line sent and one answer read. */
function reach({ host, port, tls = false, send }) {
  return new Promise((resolve, reject) => {
    const socket = tls ? connectTls({ host, port, servername: isIP(host) ? undefined : host }) : connectPlain({ host, port });
    const finish = (settle, value) => {
      socket.destroy();
      settle(value);
    };
    socket.setTimeout(PATIENCE_MS, () => finish(reject, new Error('no answer in 5 seconds')));
    socket.once('error', (error) => finish(reject, error));
    socket.once(tls ? 'secureConnect' : 'connect', () => {
      if (!send) return finish(resolve, '');
      socket.write(send);
      socket.once('data', (data) => finish(resolve, String(data)));
    });
  });
}

/** `one` is what a single database user may open; 0 says no limit of its own. */
export function connectionsAllowed(most, everybody, one) {
  const allowed = one > 0 ? Math.min(one, everybody) : everybody;
  const said = `The API opens up to ${most}, and the database allows ${allowed}`;
  if (most + CONNECTIONS_TO_SPARE <= allowed) return ok('Database connections', said);
  return warning(
    'Database connections',
    `${said}. Visitors get an error when they run out. Raise ${one > 0 && one <= everybody ? 'max_user_connections' : 'max_connections'} to ${most + CONNECTIONS_TO_SPARE} or more, or set DF_RENDER_THREADS=2.`,
  );
}

const FINDING_DAYS = 30;

/** What the running API noticed about its own queries. `rows` are settings it keeps for this. */
export function checkIsolation(rows, today = new Date()) {
  const since = new Date(today.getTime() - FINDING_DAYS * 86_400_000).toISOString();
  const recent = rows
    .map(({ value }) => (typeof value === 'string' ? JSON.parse(value) : value)?.v)
    .filter((entry) => entry && entry.at >= since)
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  if (recent.length === 0) return [ok('Stores kept apart', `No query without its store in ${FINDING_DAYS} days`)];
  return recent.map(({ table, place, refused, at }) =>
    warning(
      'Stores kept apart',
      `${place} asked for "${table}" without saying which store, last on ${at.slice(0, 10)}. ` +
        (refused
          ? 'It was refused, so something there does not work. Tell the developers.'
          : 'It ran, and may have used another store\'s rows. Tell the developers today.'),
    ));
}

async function checkDatabase(root, env) {
  const url = addressOf(env.DATABASE_URL);
  if (!url || !/^(mysql|mariadb):$/.test(url.protocol)) return [];
  const { createMysqlPool, mostConnections } = require(join(root, 'apps/api/dist/core/database/mysql-executor.js'));
  const pool = await createMysqlPool(env.DATABASE_URL.trim());
  const rows = async (sql, values) => (await pool.query(sql, values))[0];
  const found = [];
  try {
    const asked = Date.now();
    const [{ now, version }] = await rows('SELECT UTC_TIMESTAMP(3) AS now, VERSION() AS version');
    const apart = Math.abs(new Date(now).getTime() - (asked + Date.now()) / 2);
    found.push(ok('Database', `${url.hostname}${url.pathname} answers (${version})`));
    found.push(
      apart > 5000
        ? problem('Clock', `This machine and the database are ${Math.round(apart / 1000)} s apart. Turn on time synchronisation on both.`)
        : ok('Clock', `${new Date().toISOString()}, the same as the database's`),
    );

    const { renderThreadsFrom } = require(join(root, 'apps/api/dist/storefront/infrastructure/render-pool.js'));
    const [{ everybody, one }] = await rows('SELECT @@max_connections AS everybody, @@max_user_connections AS one');
    found.push(connectionsAllowed(mostConnections(renderThreadsFrom(env, availableParallelism(), true)), Number(everybody), Number(one)));

    // Not `migrate:status`, which makes its own table when there is none.
    const tables = new Set((await rows('SHOW TABLES')).map((row) => String(Object.values(row)[0])));
    if (tables.has('platform_settings')) {
      found.push(...checkIsolation(await rows("SELECT `value` FROM `platform_settings` WHERE `handle` LIKE 'isolation.%'")));
    }
    const files = readMigrations(root);
    const applied = new Map(
      tables.has('schema_migrations')
        ? (await rows('SELECT `version`, `checksum` FROM `schema_migrations`')).map((row) => [row.version, row.checksum])
        : [],
    );
    const pending = files.filter((file) => !applied.has(file.version)).map((file) => file.version);
    const changed = files.filter((file) => applied.has(file.version) && applied.get(file.version) !== file.checksum);
    const unknown = [...applied.keys()].filter((version) => !files.some((file) => file.version === version));
    if (pending.length > 0) found.push(problem('Migrations', `Not applied: ${pending.join(', ')}. Run: platform migrate`));
    if (changed.length > 0) found.push(problem('Migrations', `Edited after they ran: ${changed.map((file) => file.version).join(', ')}`));
    if (unknown.length > 0) {
      found.push(problem('Migrations', `The database is newer than this code: ${unknown.join(', ')}. Deploy the release it belongs to.`));
    }
    if (pending.length + changed.length + unknown.length > 0) return found;
    found.push(ok('Migrations', `All ${files.length} applied`));

    const [{ n: seeded }] = await rows('SELECT COUNT(*) AS n FROM `users` WHERE `email` IN (?)', [SEEDED]);
    if (Number(seeded) > 0) {
      found.push(problem('Accounts', 'Holds the development accounts, whose password is public. Start again with an empty database.'));
    }
    const [{ n: operators }] = await rows(
      'SELECT COUNT(DISTINCT u.`id`) AS n FROM `role_assignments` ra JOIN `roles` r ON r.`id` = ra.`role_id` ' +
        "JOIN `users` u ON u.`id` = ra.`user_id` WHERE r.`category` = 'platform' AND r.`deleted_at` IS NULL " +
        "AND u.`status` = 'active' AND u.`deleted_at` IS NULL",
    );
    found.push(
      Number(operators) > 0
        ? ok('Operators', String(operators))
        : warning('Operators', 'None yet. Run: platform operator:create you@example.com'),
    );
    const [signup] = await rows("SELECT `value` FROM `platform_settings` WHERE `handle` = 'auth.signup'");
    const { signupPolicyFrom } = require(join(root, 'apps/api/dist/auth/domain/signup-policy.js'));
    const stored = typeof signup?.value === 'string' ? JSON.parse(signup.value) : signup?.value;
    found.push(
      signupPolicyFrom(signup ? (stored?.v ?? '') : null) === 'invited'
        ? ok('New accounts', 'Invited people only')
        : warning('New accounts', 'Anyone who can open the admin can make an account and a store. To change it: /platform/users'),
    );
    const states = await listModuleStates(root, { url: env.DATABASE_URL.trim() });
    const named = (state) => states.filter((entry) => entry.releaseState === state).map((entry) => entry.moduleId).join(', ') || 'none';
    found.push(info('Public modules', named('public')));
    if (named('selected') !== 'none') found.push(info('For selected stores', named('selected')));
    return found;
  } catch (error) {
    found.push(problem('Database', `${url.hostname}${url.pathname}: ${error.message || error.code}`));
    return found;
  } finally {
    await pool.end();
  }
}

async function checkRedis(env) {
  const url = addressOf(env.REDIS_URL);
  // Said, because a person who reads "Redis" in a settings file starts to look for one.
  if (!url) return [info('Redis', 'Not set, and not needed: nothing in this release uses it.')];
  try {
    const answer = await reach({
      host: url.hostname, port: Number(url.port || 6379), tls: url.protocol === 'rediss:', send: 'PING\r\n',
    });
    // Asked without the password, so "NOAUTH" is an answer too.
    if (!/^(\+PONG|-NOAUTH)/.test(answer)) throw new Error('something else answers there');
    return [ok('Redis', `${url.hostname}:${url.port || 6379} answers. Nothing in this release uses it.`)];
  } catch (error) {
    return [warning('Redis', `${url.hostname}:${url.port || 6379}: ${error.message || error.code}. Nothing in this release uses it.`)];
  }
}

async function checkMailServer(root, env) {
  if (given(env, 'MAIL_TRANSPORT') && given(env, 'MAIL_TRANSPORT').toLowerCase() !== 'smtp') return [];
  const mail = require(join(root, 'apps/api/dist/core/mail/index.js'));
  let settings;
  try {
    settings = mail.smtpSettings(mail.mailConfigFromEnv(env, 'production'));
  } catch {
    return []; // Said already, with the settings.
  }
  try {
    await reach({ host: settings.host, port: settings.port, tls: settings.tls === 'implicit' });
    return [ok('Mail server', 'Takes a connection. Nothing was sent; to test sending: platform mail:test you@example.com')];
  } catch (error) {
    return [problem('Mail server', `${settings.host}:${settings.port}: ${error.message || error.code}`)];
  }
}

/** Asks the system whether this user may write there, and writes nothing. */
/** `needs` is the largest single thing that has to fit, in bytes. */
export async function checkFolder(subject, folder, { root, inside, needs = 1024 ** 3 }) {
  let place = folder;
  while (!existsSync(place) && dirname(place) !== place) place = dirname(place);
  const found = [];
  try {
    await access(place, constants.W_OK | constants.X_OK);
    const { bavail, bsize } = await statfs(place);
    const free = (bavail * bsize) / 1024 ** 3;
    const missing = place === folder ? '' : ' (made on first use)';
    found.push(
      free * 1024 ** 3 < needs
        ? warning(subject, `${folder}: only ${Math.floor(free * 1024)} MB free on that disk, and one file may be ${Math.ceil(needs / 1024 ** 2)} MB`)
        : ok(subject, `${folder}${missing}: ${userInfo().username} may write, ${Math.floor(free)} GB free`),
    );
  } catch {
    found.push(problem(subject, `${folder}: ${userInfo().username} may not write there. Run this as the user the API runs as.`));
  }
  if (`${folder}/`.startsWith(`${root}/`)) {
    found.push(warning(subject, `Inside the program's own folder, which an update may replace. Set ${inside} to a folder elsewhere.`));
  }
  return found;
}

/** What one video may be. A setting that cannot be read is told by `checkSettings`. */
function largestVideo(root, env) {
  const { storageConfigFromEnv } = require(join(root, 'apps/api/dist/modules/files/config/index.js'));
  try {
    return storageConfigFromEnv(env).maxVideoBytes;
  } catch {
    return undefined;
  }
}

async function checkStorage(root, env) {
  const { resolveFromInstall } = require(join(root, 'apps/api/dist/core/install-root.js'));
  const themes = resolveFromInstall(env.DF_THEME_ROOT ?? 'theme');
  const found = await checkFolder('Theme files', themes, { root, inside: 'DF_THEME_ROOT' });
  const named = process.execArgv.filter((arg) => arg.startsWith('--env-file')).map((arg) => arg.slice(arg.indexOf('=') + 1));
  for (const file of new Set([join(root, '.env'), ...named.map((path) => resolve(path))])) {
    // Its group may read it: that is how the service's own user does.
    if (existsSync(file) && ((await stat(file)).mode & 0o007) !== 0) {
      found.push(warning('Settings file', `Every user of this machine can read ${file}, and it holds passwords. Run: chmod 640 ${file}`));
    }
  }

  if (given(env, 'STORAGE_SPOOL_DIR')) {
    const waiting = resolveFromInstall(given(env, 'STORAGE_SPOOL_DIR'));
    found.push(...(await checkFolder('Arriving videos', waiting, { root, inside: 'STORAGE_SPOOL_DIR', needs: largestVideo(root, env) })));
  } else {
    found.push(warning('Arriving videos', 'STORAGE_SPOOL_DIR is not set, so they wait in the temporary folder, which a locked-down service may not write.'));
  }

  const provider = env.STORAGE_PROVIDER ?? 'local';
  if (provider === 'local') {
    return [...(await checkFolder('Uploaded files', resolveFromInstall(env.STORAGE_ROOT ?? '.data/files'), { root, inside: 'STORAGE_ROOT' })), ...found];
  }
  if (provider !== 's3') return [problem('STORAGE_PROVIDER', 'Must be local or s3.'), ...found];
  const missing = ['STORAGE_BUCKET', 'STORAGE_REGION', 'STORAGE_ACCESS_KEY_ID', 'STORAGE_SECRET_ACCESS_KEY'].filter((name) => !given(env, name));
  return [
    missing.length > 0
      ? problem('Uploaded files', `Not set: ${missing.join(', ')}`)
      : info('Uploaded files', 'In a bucket. Whether it can be written to was not tried: upload one picture to see.'),
    ...found,
  ];
}

async function answers(address) {
  const response = await fetch(address, { redirect: 'manual', signal: AbortSignal.timeout(PATIENCE_MS) });
  return { status: response.status, body: await response.text() };
}
/** `fetch failed` says nothing; what is under it does. */
const why = (error) => error.cause?.message || error.cause?.code || error.message;

/**
 * Both programs, and each public name from here.
 *
 * Not answering is a warning, because this is also run before the first start.
 * A name that leads to the wrong program is a problem whenever it is seen.
 */
async function checkRunning(root, env) {
  const found = [];
  const built = existsSync(join(root, 'apps/web/.next/BUILD_ID'));
  found.push(built ? ok('Build', 'The admin is built') : problem('Build', 'The admin is not built. Run: pnpm build'));

  const apiPort = given(env, 'API_PORT') || given(env, 'PORT') || '4000';
  const host = given(env, 'HOST');
  const health = `http://${isIP(host) === 4 && host !== '0.0.0.0' ? host : '127.0.0.1'}:${apiPort}/health`;
  const seen = await answers(health).catch(() => null);
  found.push(
    seen?.status === 200 && seen.body.includes('"ok"')
      ? ok('API', `${health} answers`)
      : warning('API', `${health} does not answer. Expected until it is started.`),
  );

  const stores = given(env, 'DF_STOREFRONT_HOST');
  const nobody = `check-${randomBytes(4).toString('hex')}`;
  const places = [
    ['Admin address', addressOf(env.WEB_PUBLIC_URL), '/lookup', ({ status }) => status === 200],
    // No store has this name, so the right answer is the platform's own "not found" page.
    ['Store addresses', stores && addressOf(`https://${nobody}.${stores}`), '/', ({ status, body }) => status === 404 && body.includes('<html')],
    ['File address', addressOf(env.STORAGE_PUBLIC_URL), `/files/${nobody}/none.png`, ({ status, body }) => status === 404 && !body.includes('<html')],
  ];
  for (const [subject, base, path, right] of places) {
    if (!base || base.protocol !== 'https:') continue;
    const address = `${base.origin}${path}`;
    try {
      await lookup(base.hostname);
    } catch {
      found.push(problem(subject, `${base.hostname} has no DNS record.`));
      continue;
    }
    try {
      const answer = await answers(address);
      found.push(
        right(answer)
          ? ok(subject, `${base.origin} answers, with a certificate this machine accepts`)
          : seen
            ? problem(subject, `${address} answered ${answer.status}, which is not what this platform would say. Check the proxy.`)
            : warning(subject, `${address} answered ${answer.status}. Expected until the API and the admin are started.`),
      );
    } catch (error) {
      found.push(warning(subject, `${base.origin}: ${why(error)}`));
    }
  }
  return found;
}

/** Every finding, in the order somebody would fix them. */
export async function inspectDeployment(root, env = process.env) {
  if (!existsSync(join(root, 'apps/api/dist/main.js')) || !existsSync(join(root, 'packages/config/dist/index.js'))) {
    return [problem('Build', 'The API is not built. Run: pnpm build')];
  }
  const clean = cleaner(env);
  const found = [
    ...checkSettings(root, env),
    ...(await checkDatabase(root, env)),
    ...(await checkRedis(env)),
    ...(await checkMailServer(root, env)),
    ...(await checkStorage(root, env)),
    ...(await checkRunning(root, env)),
  ];
  return found.map((entry) => ({ ...entry, detail: clean(entry.detail) }));
}

/** The command: prints, and answers whether anything has to be fixed. */
export async function runDeploymentDoctor(root, { env = process.env, print = console.log, colour = (level, text) => text } = {}) {
  const found = await inspectDeployment(root, env);
  const word = { ok: 'ok     ', info: 'note   ', warning: 'WARNING', problem: 'PROBLEM' };
  print('');
  for (const { level, subject, detail } of found) print(`  ${colour(level, word[level])}  ${subject}: ${detail}`);
  const count = (level) => found.filter((entry) => entry.level === level).length;
  const [problems, warnings] = [count('problem'), count('warning')];
  print(`\n${problems} to fix, ${warnings} to read. Nothing was changed.\n`);
  return problems === 0;
}
