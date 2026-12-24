/**
 * Platform CLI · tests/deployment-doctor.test.mjs
 * `platform doctor` finds what is unsafe, keeps secrets to itself, and the
 * launch guide's own settings pass it.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { globSync, readFileSync } from 'node:fs';
import { chmod, mkdtemp, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

import { ROOT } from '../../../apps/api/tests/stack.mjs';
import { checkFolder, checkSettings, connectionsAllowed, inspectDeployment, runDeploymentDoctor, sameSite } from '../src/deployment-doctor.mjs';
import { migrate } from '../src/migrate.mjs';

const require = createRequire(import.meta.url);

const guide = readFileSync(join(ROOT, 'docs/LAUNCH.md'), 'utf8');
const block = /<!-- launch:settings -->\n```\n([\s\S]*?)\n```/.exec(guide)[1];
const SECRET = '0123456789abcdef'.repeat(4);
const settings = Object.fromEntries(
  block
    .split('\n')
    .filter((line) => /^[A-Z]/.test(line))
    .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).replace(/^"|"$/g, '')]),
);
const good = {
  ...settings,
  DATABASE_URL: settings.DATABASE_URL.replace('<database password>', 'Tr0ubadour'),
  SESSION_SECRET: SECRET,
  SMTP_USERNAME: 'someone',
  SMTP_PASSWORD: 'mail-pass-phrase',
};
const levels = (env, level) => checkSettings(ROOT, env).filter((entry) => entry.level === level).map((entry) => entry.subject);

test("the guide's settings have nothing to fix and nothing to warn about", () => {
  assert.deepEqual(checkSettings(ROOT, good).filter((entry) => entry.level !== 'ok'), []);
});

test('a server that does not say where domains point is warned, by the name that is missing', () => {
  assert.deepEqual(levels({ ...good, DF_DOMAIN_IPV4: '' }, 'warning'), ['DF_DOMAIN_IPV4']);
  assert.deepEqual(levels({ ...good, DF_DOMAIN_IPV4: ' ', DF_DOMAIN_CNAME: undefined }, 'warning'), ['DF_DOMAIN_CNAME, DF_DOMAIN_IPV4']);
  assert.deepEqual(levels({ ...good, DF_DOMAIN_IPV4: 'example-shops.com' }, 'problem'), ['DF_DOMAIN_IPV4']);
});

test('the restore exercise leaves the real database, whatever stands behind its name', () => {
  const restore = /<!-- launch:restore -->\n```bash\n([\s\S]*?)\n```/.exec(guide)[1];
  const change = /sed -e '([^']+)'/.exec(restore)[1];
  const accepts = /grep -qE '([^']+)'/.exec(restore)[1];
  const address = 'DATABASE_URL=mysql://blog:secret@db.example.com:3306';
  for (const ending of ['', '?tls=/etc/blog/database-ca.pem', '?tls=system', '?allowPublicKeyRetrieval=true']) {
    const changed = execFileSync('sed', ['-e', change], { input: `${address}/blog${ending}\n`, encoding: 'utf8' });
    assert.equal(changed, `${address}/blog_restore${ending}\n`);
    execFileSync('grep', ['-qE', accepts], { input: changed });
  }
  // A name the line does not know stops the exercise.
  assert.throws(() => execFileSync('grep', ['-qE', accepts], { input: `${address}/blog?tls=system\n` }));
});

test('every setting the guide names is one the programs read', () => {
  for (const name of Object.keys(settings)) {
    const used = execFileSync('git', ['grep', '-l', name, '--', 'apps/*.ts', 'apps/*.mjs', 'packages/*.ts'], { cwd: ROOT, encoding: 'utf8' });
    assert.notEqual(used.split('\n').filter((file) => file && !file.includes('/tests/')).length, 0, name);
  }
});

test('a site or support address nobody set, or nobody can use, is warned about', () => {
  assert.deepEqual(levels({ ...good, DF_PUBLIC_SITE_URL: '', DF_SUPPORT_EMAIL: '' }, 'warning'), ['DF_PUBLIC_SITE_URL', 'DF_SUPPORT_EMAIL']);
  assert.deepEqual(levels({ ...good, DF_PUBLIC_SITE_URL: 'notes.test' }, 'warning'), ['DF_PUBLIC_SITE_URL']);
  assert.deepEqual(levels({ ...good, DF_SUPPORT_EMAIL: 'help@deservefirst.example' }, 'warning'), ['DF_SUPPORT_EMAIL']);
});

for (const [subject, change] of [
  ['NODE_ENV', { NODE_ENV: 'development' }],
  ['NODE_ENV', { NODE_ENV: 'prod' }],
  ['SESSION_SECRET', { SESSION_SECRET: '' }],
  ['SESSION_SECRET', { SESSION_SECRET: 'development-secret-not-for-production' }],
  ['SESSION_SECRET', { SESSION_SECRET: 'a'.repeat(64) }],
  ['DATABASE_URL', { DATABASE_URL: '' }],
  ['DATABASE_URL', { DATABASE_URL: 'postgres://a:b@127.0.0.1/c' }],
  ['DATABASE_URL', { DATABASE_URL: 'mysql://root:root@127.0.0.1/c' }],
  ['TRUSTED_PROXIES', { TRUSTED_PROXIES: '' }],
  ['TRUSTED_PROXIES', { TRUSTED_PROXIES: 'nginx' }],
  ['WEB_PUBLIC_URL', { WEB_PUBLIC_URL: 'http://admin.example.com' }],
  ['DF_ADMIN_ORIGIN', { DF_ADMIN_ORIGIN: '' }],
  ['DF_STOREFRONT_HOST', { DF_STOREFRONT_HOST: '' }],
  ['DF_STOREFRONT_HOST', { DF_STOREFRONT_HOST: 'https://example-shops.com' }],
  ['DF_STOREFRONT_SCHEME', { DF_STOREFRONT_SCHEME: 'http' }],
  ['DF_PLATFORM_HOSTS', { DF_PLATFORM_HOSTS: 'static.example-shops.com' }],
  ['STORAGE_PUBLIC_URL', { STORAGE_PUBLIC_URL: '' }],
  ['Uploads', { STORAGE_MAX_VIDEO_BYTES: '1GB' }],
  ['Uploads', { STORAGE_QUOTA_BYTES: 'ten' }],
  ['DF_WEBHOOK_ALLOW_LOOPBACK', { DF_WEBHOOK_ALLOW_LOOPBACK: 'true' }],
  ['NODE_TLS_REJECT_UNAUTHORIZED', { NODE_TLS_REJECT_UNAUTHORIZED: '0' }],
  ['Email', { MAIL_TRANSPORT: 'memory' }],
  ['Email', { SMTP_HOST: '' }],
]) {
  test(`${subject}: ${JSON.stringify(Object.values(change)[0])} has to be fixed`, () => {
    assert.ok(levels({ ...good, ...change }, 'problem').includes(subject));
  });
}

test('stores on the domain of the admin are worth a warning', () => {
  assert.ok(levels({ ...good, DF_STOREFRONT_HOST: 'blogs.example.com' }, 'warning').includes('DF_STOREFRONT_HOST'));
  assert.equal(sameSite('one.co.uk', 'two.co.uk'), false);
  assert.equal(sameSite('a.one.co.uk', 'one.co.uk'), true);
});

/** Nothing here is reachable, so every failure text gets its chance to leak. */
const nowhere = {
  ...good,
  DATABASE_URL: 'mysql://blog:p%40ss%2Fphrase@127.0.0.1:1/blog',
  REDIS_URL: 'redis://:redis-pass-phrase@127.0.0.1:1',
  SMTP_HOST: '127.0.0.1',
  SMTP_PORT: '1',
  STORAGE_PROVIDER: 's3',
  STORAGE_BUCKET: 'pictures',
  STORAGE_SECRET_ACCESS_KEY: 'storage-pass-phrase',
  WEB_PUBLIC_URL: 'https://127.0.0.1:1',
  DF_ADMIN_ORIGIN: 'https://127.0.0.1:1',
  STORAGE_PUBLIC_URL: 'https://127.0.0.1:1',
  DF_STOREFRONT_HOST: '',
  API_PORT: '1',
};

test('no secret is printed, whatever fails, and the answer is no', async () => {
  const lines = [];
  // A secret pasted into the wrong setting is printed with it, so it is hidden there too.
  const ready = await runDeploymentDoctor(ROOT, { env: { ...nowhere, HOST: SECRET }, print: (line) => lines.push(line) });
  const text = lines.join('\n');
  assert.equal(ready, false);
  for (const secret of [SECRET, 'p@ss/phrase', 'p%40ss', 'redis-pass-phrase', 'mail-pass-phrase', 'storage-pass-phrase']) {
    assert.ok(!text.includes(secret), `printed ${secret}`);
  }
  assert.match(text, /\[hidden\]/);
  assert.match(text, /PROBLEM {2}Database: /);
  assert.match(text, /PROBLEM {2}Mail server: /);
});

test('the proxy, the video limit and the service in the guide fit together', async () => {
  const proxy = Number(/client_max_body_size (\d+)m;/.exec(guide)[1]) * 1024 ** 2;
  assert.ok(proxy > Number(settings.STORAGE_MAX_VIDEO_BYTES), 'nginx refuses what the platform takes');
  const writable = /ReadWritePaths=(\S+)/.exec(guide)[1];
  for (const name of ['STORAGE_ROOT', 'DF_THEME_ROOT', 'STORAGE_SPOOL_DIR']) {
    assert.ok(settings[name].startsWith(`${writable}/`), `the service may not write ${name}`);
  }
  const found = await inspectDeployment(ROOT, { ...nowhere, STORAGE_SPOOL_DIR: '' });
  assert.equal(found.find((entry) => entry.subject === 'Arriving videos').level, 'warning');
});

test('a mail server that starts in the clear is not spoken to in TLS', async (t) => {
  const server = createServer((socket) => {
    socket.on('error', () => {});
    socket.write('220 hello\r\n');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close());
  const found = await inspectDeployment(ROOT, { ...nowhere, SMTP_PORT: String(server.address().port) });
  assert.equal(found.find((entry) => entry.subject === 'Mail server').level, 'ok');
});

test('the folder uploads wait in must be writable and hold the largest video', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'doctor-spool-'));
  t.after(async () => { await chmod(folder, 0o700); await rm(folder, { recursive: true }); });
  const look = async (needs) => (await checkFolder('Waiting', folder, { root: ROOT, inside: 'STORAGE_SPOOL_DIR', needs }))[0];
  assert.equal((await look(1)).level, 'ok');
  const full = await look(Number.MAX_SAFE_INTEGER);
  assert.equal(full.level, 'warning');
  assert.match(full.detail, /MB free on that disk, and one file may be/);

  await chmod(folder, 0o500);
  assert.equal((await look(1)).level, 'problem');
  const said = (await inspectDeployment(ROOT, { ...nowhere, STORAGE_SPOOL_DIR: folder })).find((entry) => entry.subject === 'Arriving videos');
  assert.equal(said.level, 'problem', 'and the whole check asks about it');
});

test('a database that allows fewer connections than the API opens is worth a warning', () => {
  assert.equal(connectionsAllowed(27, 151, 0).level, 'ok');
  assert.equal(connectionsAllowed(27, 37, 0).level, 'ok');
  assert.match(connectionsAllowed(27, 30, 0).detail, /up to 27, .* allows 30\. .* Raise max_connections to 37 /);
  const one = connectionsAllowed(27, 151, 20);
  assert.equal(one.level, 'warning');
  assert.match(one.detail, /allows 20\. .* Raise max_user_connections to 37 /);
});

test('every database pool the API opens has a limit, and all of them are counted', () => {
  const calls = globSync('apps/api/src/**/*.ts', { cwd: ROOT }).flatMap((file) =>
    [...readFileSync(join(ROOT, file), 'utf8').matchAll(/await createMysqlPool\(([^;]*)\);/g)].map(([, given]) => [
      file.split('/').pop(), ...(given.match(/\b[A-Z_]+_CONNECTIONS\b/g) ?? ['no limit']),
    ].join(' ')),
  );
  // One more pool here is one more to count in `mostConnections`.
  assert.deepEqual(calls.sort(), [
    'composition-root.ts RENDER_THREAD_CONNECTIONS API_CONNECTIONS',
    'shard-directory-store.ts DIRECTORY_CONNECTIONS',
  ]);
  const { mostConnections } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  assert.equal(mostConnections(4), 27);
});

test('the database is read and left as it was', { skip: process.env.DATABASE_URL ? false : 'set DATABASE_URL' }, async (t) => {
  const { createMysqlPool } = require(join(ROOT, 'apps/api/dist/core/database/mysql-executor.js'));
  const address = new URL(process.env.DATABASE_URL);
  const schema = `${address.pathname.slice(1)}_doctor`;
  address.pathname = `/${schema}`;
  const url = address.href;
  // Its own, and empty: the shared helper hands back one that is filled.
  const admin = await createMysqlPool(process.env.DATABASE_URL);
  await admin.query(`DROP DATABASE IF EXISTS \`${schema}\``);
  await admin.query(`CREATE DATABASE \`${schema}\` CHARACTER SET utf8mb4`);
  const pool = await createMysqlPool(url);
  t.after(async () => {
    await pool.end();
    await admin.query(`DROP DATABASE \`${schema}\``);
    await admin.end();
  });
  const says = async (subject) =>
    (await inspectDeployment(ROOT, { ...nowhere, DATABASE_URL: url }))
      .filter((entry) => entry.subject === subject)
      .map((entry) => `${entry.level} ${entry.detail}`)
      .join('\n');

  assert.match(await says('Migrations'), /^problem Not applied: 0001/);
  assert.match(await says('Database connections'), /^(ok|warning) The API opens up to \d+, and the database allows \d+/);
  assert.equal((await pool.query('SHOW TABLES'))[0].length, 0, 'an empty database is still empty');

  await migrate(ROOT, { url });
  assert.match(await says('Migrations'), /^ok All/);
  assert.match(await says('Operators'), /^warning None yet/);
  assert.match(await says('New accounts'), /^warning Anyone /);
  await pool.query('INSERT INTO `platform_settings` (`id`, `handle`, `setting_key`, `value`) VALUES (?, ?, ?, ?)', ['set_1', 'auth.signup', 'auth.signup', '{"v":"invited"}']);
  assert.match(await says('New accounts'), /^ok Invited people only/);
  assert.equal(await says('Accounts'), '');
  assert.match(await says('Stores kept apart'), /^ok No query/);
  for (const [id, found] of [
    ['new', { table: 'orders', place: 'Orders.find (orders.js:7)', refused: false, at: new Date().toISOString() }],
    ['old', { table: 'pages', place: 'Pages.find (pages.js:7)', refused: true, at: '2020-01-01T00:00:00.000Z' }],
  ]) {
    await pool.query('INSERT INTO `platform_settings` (`id`, `handle`, `setting_key`, `value`) VALUES (?, ?, ?, ?)', [id, `isolation.${id}`, `isolation.${id}`, JSON.stringify({ v: found })]);
  }
  assert.match(await says('Stores kept apart'), /^warning Orders\.find \(orders\.js:7\) asked for "orders" .*It ran[^\n]*$/);
  await pool.query("INSERT INTO `users` (`id`, `email`) VALUES ('u1', 'dev@acme.test')");
  assert.match(await says('Accounts'), /^problem /);

  await pool.query("UPDATE `schema_migrations` SET `checksum` = 'x' WHERE `version` = '0002'");
  assert.match(await says('Migrations'), /^problem Edited after they ran: 0002/);
  const [columns] = await pool.query('SHOW COLUMNS FROM `schema_migrations`');
  const names = columns.map((column) => `\`${column.Field}\``);
  const values = names.map((name) => (name === '`version`' ? "'9999'" : name));
  await pool.query(`INSERT INTO \`schema_migrations\` (${names}) SELECT ${values} FROM \`schema_migrations\` WHERE \`version\` = '0001'`);
  assert.match(await says('Migrations'), /The database is newer than this code: 9999/);
});
