/**
 * Core · lasting-access/tests/lasting-access.test.mjs
 * Every writer of a table that lets somebody in, by name.
 *
 * Such a write has to go through `LastingAccess`, or a request that was allowed
 * a moment ago gives access after the owner of an account has ended everybody
 * else's. The next one will be written by somebody who has not read that, so
 * the source is searched: a writer that is in neither list fails here, and so
 * does a table that keeps a secret and that nobody has thought about.
 * Layer: tests.
 */

import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';

const SRC = new URL('../../../', import.meta.url).pathname;

/** What a row in one of these is worth something for, once the request is over. */
const LETS_IN = [
  'webhook_subscriptions', 'app_installations', 'app_tokens', 'app_authorization_codes',
  'app_automation_tokens', 'partner_store_links', 'partner_staff', 'memberships',
  'role_assignments', 'sessions', 'login_flows', 'verification_tokens', 'users',
];

/** Give access, and take `Allowed` for it. */
const GIVE = new Set([
  'core/webhooks/webhook.repository.ts insert',
  'apps/infrastructure/app.repository.ts insertInstallation',
  'apps/infrastructure/app.repository.ts reinstall',
  'apps/infrastructure/app.repository.ts insertCode',
  'apps/infrastructure/app.repository.ts claimCode',
  'apps/infrastructure/app.repository.ts insertToken',
  'apps/infrastructure/app.repository.ts insertAutomationToken',
  'auth/infrastructure/access-review.repository.ts putBack',
  'auth/infrastructure/access-review.repository.ts decidePerson',
  'auth/infrastructure/access-review.repository.ts takeOver',
  'auth/infrastructure/access-review.repository.ts openApp',
  'auth/infrastructure/device.repository.ts writePassword',
  'auth/infrastructure/identity.repository.ts enableMfa',
  'auth/infrastructure/identity.repository.ts disableMfa',
  'auth/infrastructure/identity.repository.ts replaceRecoveryCodes',
  'auth/infrastructure/identity.repository.ts setFirstPassword',
  'auth/infrastructure/identity.repository.ts createMembership',
  'auth/infrastructure/identity.repository.ts assignRole',
]);

/** Do not take it, and why that is right. */
const OTHERWISE = {
  'core/webhooks/webhook.repository.ts recordOutcome': 'only a row still active, and never to active',
  'core/webhooks/webhook.repository.ts remove': 'ends one',
  'core/lasting-access/lasting-access.ts locked': 'the door: holds the row',
  'core/lasting-access/lasting-access.ts assertStillLetIn': 'the door: writes back what is there',
  'apps/infrastructure/app.repository.ts endInstallation': 'ends one',
  'apps/infrastructure/app.repository.ts revokeAutomationToken': 'ends one',
  'apps/infrastructure/app.repository.ts touchAutomationToken': 'when it was last used',
  'apps/infrastructure/app.repository.ts revokeTokensFor': 'ends them',
  'auth/infrastructure/access-review.repository.ts pauseOthers': 'pauses, inside withAccountHeld',
  'auth/infrastructure/access-review.repository.ts addresses': 'opens inside give; else it ends them',
  'auth/infrastructure/address-proof.repository.ts reset': 'by a mailed link, inside withAccountHeld',
  'auth/infrastructure/address-proof.repository.ts withAccountHeld': 'the other side of the door',
  'auth/infrastructure/address-proof.repository.ts settleAccount': 'by a mailed link, inside withAccountHeld',
  'auth/infrastructure/address-proof.repository.ts setAside': 'closes an account',
  'auth/infrastructure/address-proof.repository.ts endEverything': 'ends them',
  'auth/infrastructure/address-proof.repository.ts endWaysIn': 'ends them',
  'auth/infrastructure/address-proof.repository.ts moveInvitations': 'called by settleAccount only',
  'auth/infrastructure/device.repository.ts end': 'ends one',
  'auth/infrastructure/device.repository.ts endOthers': 'ends them',
  'auth/infrastructure/end-sessions.ts endAppsActingAs': 'ends them',
  'auth/infrastructure/end-sessions.ts signOutOfOrganization': 'ends them, or shuts one organization to them',
  'auth/infrastructure/identity.repository.ts createUser': 'a new account, with nothing in it',
  'auth/infrastructure/identity.repository.ts updateProfile': 'a name and a language',
  'auth/infrastructure/partner.repository.ts insertStaff': 'their own new partner, or an invited seat, which opens nothing',
  'auth/infrastructure/partner.repository.ts saveStaff': 'removes one',
  'auth/infrastructure/partner.repository.ts insertRequest': 'a question, which opens nothing',
  'auth/infrastructure/partner.repository.ts writeLink': 'a request opens nothing; a granted one takes Allowed (insertGranted)',
  'auth/infrastructure/partner.repository.ts moveLink': 'an answer takes Allowed (answerLink); handing over opens nothing',
  'auth/infrastructure/partner.repository.ts forgetLink': 'puts one away',
  'auth/infrastructure/platform-tenancy.repository.ts changeUserStatus': 'an operator, see moveStatus',
  'auth/infrastructure/platform-tenancy.repository.ts moveStatus': 'an operator, conditional on the status they saw',
  'auth/infrastructure/session.repository.ts rotate': 'conditional on the session standing',
  'auth/infrastructure/session.repository.ts rescope': 'seats and permissions are read at every request',
  'auth/infrastructure/session.repository.ts revoke': 'ends one',
  'auth/infrastructure/session.repository.ts revokeAllForUser': 'ends them',
  'auth/infrastructure/session.repository.ts revokeForStores': 'ends them',
  'auth/infrastructure/session.repository.ts leaveStore': 'closes a store for the session in it',
  'auth/infrastructure/session.repository.ts touch': 'when it was last seen',
  'auth/infrastructure/session.repository.ts create': 'a sign-in that has proved nothing yet',
  'auth/infrastructure/session.repository.ts moveOn': 'conditional on a sign-in nobody ended',
  'auth/infrastructure/session.repository.ts passPassword': 'conditional on the password that was checked',
  'auth/infrastructure/session.repository.ts openSession': 'conditional on a sign-in nobody ended',
  'auth/infrastructure/session.repository.ts countAttempt': 'counts a try, on a sign-in nobody ended',
  'auth/infrastructure/session.repository.ts weighSecondFactor': 'uses a code up, or counts a wrong one',
  'auth/infrastructure/second-factor.ts spendCode': 'uses a code up, or counts a wrong one',
  'auth/infrastructure/staff-access.repository.ts addRole': 'staff records exist only inside exclusively, byLink or takingBack',
  'auth/infrastructure/staff-access.repository.ts addSeats': 'staff records, as above',
  'auth/infrastructure/staff-access.repository.ts endSeats': 'staff records, as above',
  'auth/infrastructure/staff-access.repository.ts endPartners': 'ends them',
  'auth/infrastructure/staff-access.repository.ts createAccount': 'an account with no password yet',
  'auth/infrastructure/staff-access.repository.ts replaceUndelivered': 'staff records, as above',
  'auth/infrastructure/staff-access.repository.ts closeInvitation': 'ends one',
  'auth/infrastructure/staff-access.repository.ts saveLink': 'staff records, as above',
  'auth/infrastructure/staff-access.repository.ts spendLink': 'uses a link up',
  'auth/infrastructure/staff-access.repository.ts openSeats': 'staff records, by the link itself',
  'auth/infrastructure/verification.repository.ts create': 'goes to the mailbox of the address, and to nobody else',
  'auth/infrastructure/verification.repository.ts confirmAddress': 'by a mailed link that "keep" withdraws',
  'auth/infrastructure/verification.repository.ts revokeOutstanding': 'ends them',
};

/** Tables that keep something secret and let nobody in. */
const NOT_A_WAY_IN = {
  apps: 'an app opens nothing until a store installs it',
  mail_messages: 'which worker is sending a letter',
  checkouts: 'one shopper’s own basket',
  payment_providers: 'the store’s own key to somebody else’s service',
  storefront_access: 'the password of the shop window, a setting like any other',
  store_domains: 'looked for in the DNS of the domain',
  store_email_confirmations: 'says that a mailbox was reached; no page opens with it',
};

const sources = (dir = SRC) =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === 'tests' ? [] : sources(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });

const HEAD =
  /^(?: {2}(?:private |protected |static |async )*([a-zA-Z]+)(?:<.*>)?\(|(?:export )?(?:async )?function ([a-zA-Z]+)|(?:export )?const ([a-zA-Z]+)\b.*(?:=>|=$|\($))/;

/** The functions and methods of a file, by name, each with its text. */
function* blocksOf(text) {
  let name = '';
  let lines = [];
  for (const line of text.split('\n')) {
    const head = HEAD.exec(line);
    if (head) {
      yield [name, lines.join('\n')];
      name = head[1] ?? head[2] ?? head[3];
      lines = [];
    }
    lines.push(line);
  }
  yield [name, lines.join('\n')];
}

const names = LETS_IN.map((table) => `'${table}'`);

const writers = () => {
  const found = new Map();
  for (const path of sources()) {
    const text = readFileSync(path, 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    if (!names.some((name) => text.includes(name))) continue;
    const blocks = [...blocksOf(text)];
    const reaches = (block) =>
      names.some((name) => block.includes(name)) ||
      // `private readonly table = 'sessions'`, and a helper that returns one.
      (/table = '([a-z_]+)'/.test(text) && block.includes('this.table'));
    const helpers = blocks
      .filter(([, block]) => reaches(block) && !/\.(insert|update|upsert|delete)\(/.test(block) && block.length < 420)
      .map(([name]) => name);
    for (const [name, whole] of blocks) {
      // The composition root is one function of thousands of lines: there, only
      // the statement that names the table counts.
      const block = whole.length < 8000 ? whole : whole.split(';').filter(reaches).join(';');
      if (!/\.(insert|update|upsert)\(/.test(block)) continue;
      if (reaches(block) || helpers.some((helper) => new RegExp(`\\b${helper}\\(`).test(block))) {
        found.set(`${relative(SRC, path)} ${name}`, block);
      }
    }
  }
  return found;
};

test('whoever writes to a table that lets somebody in is on the list', () => {
  const found = writers();
  const unknown = [...found.keys()].filter((key) => !GIVE.has(key) && !(key in OTHERWISE));
  assert.deepEqual(unknown, [], 'give access through LastingAccess, or say here why it need not');
  const gone = [...GIVE, ...Object.keys(OTHERWISE)].filter((key) => !found.has(key));
  assert.deepEqual(gone, [], 'on the list and not in the source any more');
  for (const key of GIVE) assert.match(found.get(key), /\bAllowed\b/, `${key} does not ask for it`);
});

test('nobody makes the permission themselves', () => {
  const made = sources().filter((path) => /as Allowed\b|: Allowed =/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(made.map((path) => relative(SRC, path)), ['core/lasting-access/lasting-access.ts']);
  const terminal = sources().filter((path) => readFileSync(path, 'utf8').includes('atTheTerminal'));
  assert.deepEqual(terminal.map((path) => relative(SRC, path)), ['core/lasting-access/lasting-access.ts'], 'only for commands');
});

test('no session is needed only where something else is the proof', () => {
  const used = sources().flatMap((path) => {
    const count = readFileSync(path, 'utf8').split('.onProof(').length - 1;
    return count > 0 ? [`${relative(SRC, path)} ${count}`] : [];
  });
  assert.deepEqual(used.sort(), [
    // The code an app was given, spent in the same write.
    'apps/application/app-service.ts 1',
    // The platform taking back an invitation that did not go out.
    'auth/infrastructure/staff-access.repository.ts 1',
  ]);
});

test('a table that keeps a secret is on one of the lists', () => {
  const tables = sources().filter((path) => path.endsWith('.manifest.ts')).flatMap((path) =>
    readFileSync(path, 'utf8').split(/tableName: /).slice(1).flatMap((part) =>
      /name: '\w*(?:[tT]oken|[sS]ecret|[pP]assword|[aA]piKey|refreshToken)\w*'/.test(part)
        ? [/^'([a-z_]+)'/.exec(part)[1]]
        : [],
    ),
  );
  assert.ok(tables.includes('app_tokens'), `the search finds what is there: ${tables}`);
  assert.deepEqual(tables.filter((name) => !LETS_IN.includes(name) && !(name in NOT_A_WAY_IN)), []);
});
